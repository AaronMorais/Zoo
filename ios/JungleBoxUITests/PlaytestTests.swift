import XCTest

/// Plays the real app in the simulator the way a thumb would: real touches,
/// through the same web view the App Store build ships. It also takes the
/// screenshots while it is there.
///
/// The game is a canvas, which a test cannot read, so in test runs the page
/// prints one line of plain text ("jb mode=play score=10 ...") that it can.
final class PlaytestTests: XCTestCase {
    private var shots: URL {
        URL(fileURLWithPath: ProcessInfo.processInfo.environment["JB_SHOTS"] ?? "/tmp/jb-shots")
    }

    override func setUp() {
        continueAfterFailure = true
        XCUIDevice.shared.orientation = .landscapeLeft
        try? FileManager.default.createDirectory(at: shots, withIntermediateDirectories: true)
    }

    // MARK: Helpers

    private func launch(_ query: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-jbquery", query]
        app.launch()
        return app
    }

    private func snap(_ name: String) {
        let shot = XCUIScreen.main.screenshot()
        try? shot.pngRepresentation.write(to: shots.appendingPathComponent(name + ".png"))
        let attachment = XCTAttachment(screenshot: shot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// The page's status line, as a dictionary: ["mode": "play", "score": "10", ...].
    private func status(_ app: XCUIApplication, wait: TimeInterval = 40) -> [String: String] {
        let line = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "jb ")).firstMatch
        guard line.waitForExistence(timeout: wait) else {
            XCTFail("The game never showed its status line")
            return [:]
        }
        var out: [String: String] = [:]
        for part in line.label.split(separator: " ").dropFirst() {
            let pair = part.split(separator: "=", maxSplits: 1)
            if pair.count == 2 { out[String(pair[0])] = String(pair[1]) }
        }
        print("STATUS \(line.label)")
        return out
    }

    private func point(_ app: XCUIApplication, _ text: String?) -> XCUICoordinate? {
        guard let text else { return nil }
        let xy = text.split(separator: ",").compactMap { Double($0) }
        guard xy.count == 2 else { return nil }
        return app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: xy[0], dy: xy[1]))
    }

    private func waitFor(_ app: XCUIApplication, _ key: String, _ value: String, seconds: Int = 20) -> Bool {
        for _ in 0..<(seconds * 2) {
            if status(app)[key] == value { return true }
            usleep(400_000)
        }
        return false
    }

    // MARK: Tests

    /// A plain launch, the way a player starts the app: the TapA Studios splash, then the title screen.
    func test0_Launch() {
        let app = XCUIApplication()
        // Everything about the start is as a player gets it, except that it is not counted as one.
        app.launchArguments = ["-jbquiet"]
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30))
        snap("check-launch-splash")
        let play = app.buttons["play"]
        XCTAssertTrue(play.waitForExistence(timeout: 30), "The title screen never appeared")
        sleep(4)
        snap("check-launch-title")
        XCTAssertTrue(play.isHittable, "The splash is still covering the title screen")
    }

    /// Title screen, start a game, pause it from the corner, resume.
    func test1_PlayAndPause() {
        let app = launch("probe=1&seed=21")
        XCTAssertEqual(status(app)["mode"], "menu")
        sleep(3)
        snap("check-title")

        let play = app.buttons["play"]
        XCTAssertTrue(play.waitForExistence(timeout: 20), "No play button")
        play.tap()
        XCTAssertTrue(waitFor(app, "mode", "play"), "Tapping play did not start the game")
        sleep(5)
        snap("check-playing")
        let fps = Int(status(app)["fps"] ?? "0") ?? 0
        print("RESULT frames per second while playing: \(fps)")

        // The pause button is painted on the canvas. Tap where it is painted.
        guard let corner = point(app, status(app)["pause"]) else { return XCTFail("No pause position") }
        corner.tap()
        XCTAssertTrue(waitFor(app, "mode", "paused", seconds: 6), "Tapping the pause button did not pause")
        snap("check-paused")
        let resume = app.buttons["resume"]
        XCTAssertTrue(resume.waitForExistence(timeout: 6), "No resume button")
        resume.tap()
        XCTAssertTrue(waitFor(app, "mode", "play", seconds: 6), "Resume did not resume")
    }

    /// Carry an animal to its box with a finger, then tap the box to ship it.
    func test2_CarryAndShip() {
        let app = launch("lab=1&probe=1&seed=5")
        XCTAssertTrue(waitFor(app, "mode", "play", seconds: 40))
        sleep(2)
        var s = status(app)
        guard let animal = point(app, s["animal"]), let box = point(app, s["box"]) else { return XCTFail("No animal to carry") }
        snap("check-lab-before")
        animal.press(forDuration: 0.2, thenDragTo: box, withVelocity: .slow, thenHoldForDuration: 0.2)
        sleep(1)
        s = status(app)
        print("RESULT after carrying one animal: boxed=\(s["boxed"] ?? "?") hearts=\(s["hearts"] ?? "?")")
        XCTAssertEqual(s["boxed"], "1", "The animal did not land in its box")
        XCTAssertEqual(s["hearts"], "3")
        snap("check-lab-boxed")

        // A thumb lands low. Tap under the middle of the box.
        box.withOffset(CGVector(dx: 4, dy: 30)).tap()
        sleep(1)
        s = status(app)
        print("RESULT after tapping the box: shipped=\(s["shipped"] ?? "?")")
        XCTAssertEqual(s["shipped"], "1", "Tapping the box did not ship it")

        // Two more, to see it was not luck.
        for _ in 0..<2 {
            sleep(1)
            s = status(app)
            guard let a = point(app, s["animal"]), let b = point(app, s["box"]) else { break }
            a.press(forDuration: 0.15, thenDragTo: b, withVelocity: .default, thenHoldForDuration: 0.1)
        }
        sleep(1)
        s = status(app)
        print("RESULT after three carries: score=\(s["score"] ?? "?") hearts=\(s["hearts"] ?? "?")")
        XCTAssertEqual(s["hearts"], "3")
        snap("check-lab-after")

        // Pause and resume a few times in a row. The belt is stopped here, so
        // nothing gets away while the test takes its time.
        guard let corner = point(app, s["pause"]) else { return XCTFail("No pause position") }
        var paused = 0
        for _ in 0..<4 {
            corner.tap()
            if waitFor(app, "mode", "paused", seconds: 5) { paused += 1 }
            let resume = app.buttons["resume"]
            if resume.waitForExistence(timeout: 4) { resume.tap() }
            _ = waitFor(app, "mode", "play", seconds: 5)
        }
        print("RESULT pause worked \(paused) of 4 times in a row")
        XCTAssertEqual(paused, 4)
    }

    /// The App Store pictures. Each one is taken both ways up: the simulator
    /// paints the phone's camera island into its screenshots, on the left one
    /// way and on the right the other, so the two halves without it make one
    /// clean picture.
    func test3_StoreShots() {
        let scenes: [(String, String)] = [
            ("1-title", "still=1&nosplash=1"),
            ("2-jungle-depot", "demo=show&seed=2&depot=classic&ff=144.5&stop=146.5&carry=1"),
            ("3-twin-lanes", "demo=show&seed=3&depot=twin&ff=103.5&stop=105.5&carry=1"),
            ("4-big-bend", "demo=show&seed=2&depot=bend&ff=212&stop=214&carry=1"),
            ("5-hats", "screen=hats&xp=5200&hat=tophat&still=1"),
        ]
        for (name, query) in scenes {
            XCUIDevice.shared.orientation = .landscapeLeft
            let app = launch(query)
            XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30))
            sleep(8)
            snap("store-\(name)-a")
            XCUIDevice.shared.orientation = .landscapeRight
            sleep(5)
            snap("store-\(name)-b")
        }
        XCUIDevice.shared.orientation = .landscapeLeft
    }
}
