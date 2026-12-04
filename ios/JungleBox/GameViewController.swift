import UIKit
import WebKit

/// Hosts the game. The page talks to the app through one message handler,
/// "junglebox", for the three things a web page cannot do well on its own:
/// haptics, a save file that iOS will not clear, and opening Safari.
final class GameViewController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler {
    private var webView: WKWebView?
    private let files = BundleFiles()
    private let content = WKUserContentController()
    /// The lime green of the 2012 TapA Studios splash.
    private let lime = UIColor(red: 0.612, green: 0.745, blue: 0.008, alpha: 1)
    /// The splash, held over the game until the game says it is ready.
    private var splash: UIImageView?
    private let launched = Date()

    private let lightTap = UIImpactFeedbackGenerator(style: .light)
    private let mediumTap = UIImpactFeedbackGenerator(style: .medium)
    private let heavyTap = UIImpactFeedbackGenerator(style: .heavy)
    private let rigidTap = UIImpactFeedbackGenerator(style: .rigid)
    private let notice = UINotificationFeedbackGenerator()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = lime

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(files, forURLScheme: BundleFiles.scheme)
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.isTextInteractionEnabled = false
        content.add(WeakMessageHandler(self), name: "junglebox")
        content.addUserScript(bootScript())
        config.userContentController = content

        let web = WKWebView(frame: view.bounds, configuration: config)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        // Opaque, so the system never has to blend a full screen of game with
        // whatever is behind it. The splash covers the page until it has drawn.
        web.isOpaque = true
        web.backgroundColor = lime
        web.underPageBackgroundColor = lime
        web.scrollView.backgroundColor = lime
        web.scrollView.isScrollEnabled = false
        web.scrollView.bounces = false
        web.scrollView.bouncesZoom = false
        web.scrollView.minimumZoomScale = 1
        web.scrollView.maximumZoomScale = 1
        web.scrollView.pinchGestureRecognizer?.isEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsLinkPreview = false
        web.allowsBackForwardNavigationGestures = false
        #if DEBUG
        web.isInspectable = true
        #endif
        view.addSubview(web)
        webView = web

        // The same picture as the launch screen, in the same place, so the
        // splash simply stays up while the game loads underneath.
        let cover = UIImageView(image: UIImage(named: "Splash"))
        cover.contentMode = .scaleAspectFill
        cover.clipsToBounds = true
        cover.backgroundColor = lime
        cover.frame = view.bounds
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.isUserInteractionEnabled = true
        view.addSubview(cover)
        splash = cover
        // If the page never reports in, do not sit on the splash forever.
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in self?.hideSplash() }

        loadGame()
        lightTap.prepare()
    }

    /// Fades the splash away. It always gets its moment, the way it did in 2012.
    private func hideSplash() {
        guard let cover = splash else { return }
        splash = nil
        let scripted = ProcessInfo.processInfo.arguments.contains("-jbquery")
        let wait = scripted ? 0 : max(0, 1.7 - Date().timeIntervalSince(launched))
        UIView.animate(withDuration: scripted ? 0.01 : 0.45, delay: wait, options: [.curveEaseInOut], animations: {
            cover.alpha = 0
        }, completion: { _ in
            cover.removeFromSuperview()
        })
    }

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }

    // MARK: Loading

    private func loadGame() {
        var address = "\(BundleFiles.scheme)://app/index.html"
        // `-jbquery "demo=good&ff=30"` on the command line starts the game in a
        // given state. The build uses it to take screenshots in the simulator.
        let arguments = ProcessInfo.processInfo.arguments
        // A start from the build's own tests is not somebody playing, so it is kept
        // out of the count of who plays (web/src/game/stats.ts). That is every scripted
        // start, and a plain one marked `-jbquiet`.
        if let index = arguments.firstIndex(of: "-jbquery"), index + 1 < arguments.count {
            let query = arguments[index + 1]
            address += "?" + (query.isEmpty ? "quiet=1" : query + "&quiet=1")
        } else if arguments.contains("-jbquiet") {
            address += "?quiet=1"
        }
        guard let url = URL(string: address) else { return }
        webView?.load(URLRequest(url: url))
    }

    /// Runs before the page's own code: tells the game it is inside the app
    /// and hands it the save file.
    private func bootScript() -> WKUserScript {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        var source = "window.__JB_APP = { version: \(Self.javaScriptString(version)) };"
        if let save = SaveFile.read() {
            source += "window.__JB_SAVE = \(Self.javaScriptString(save));"
        }
        return WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    /// A JSON string is also a valid JavaScript string literal.
    private static func javaScriptString(_ text: String) -> String {
        if let data = try? JSONEncoder().encode(text), let literal = String(data: data, encoding: .utf8) {
            return literal
        }
        return "\"\""
    }

    // MARK: WKNavigationDelegate

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
        // The game never leaves its own bundle.
        navigationAction.request.url?.scheme == BundleFiles.scheme ? .allow : .cancel
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // iOS can stop the page's process to reclaim memory. Start it again with the latest save.
        content.removeAllUserScripts()
        content.addUserScript(bootScript())
        loadGame()
    }

    // MARK: WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "ready":
            hideSplash()
        case "haptic":
            playHaptic(body["kind"] as? String ?? "light")
        case "save":
            if let json = body["json"] as? String { SaveFile.write(json) }
        case "open":
            if let text = body["url"] as? String, let url = URL(string: text), url.scheme == "https" {
                UIApplication.shared.open(url)
            }
        default:
            break
        }
    }

    private func playHaptic(_ kind: String) {
        switch kind {
        case "medium":
            mediumTap.impactOccurred()
        case "heavy":
            heavyTap.impactOccurred()
        case "rigid":
            rigidTap.impactOccurred()
        case "success":
            notice.notificationOccurred(.success)
        case "warning":
            notice.notificationOccurred(.warning)
        case "error":
            notice.notificationOccurred(.error)
        default:
            lightTap.impactOccurred()
        }
        lightTap.prepare()
    }
}

/// WKUserContentController keeps a strong reference to its handlers. This
/// breaks the cycle so the view controller can be released.
private final class WeakMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?

    init(_ target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}
