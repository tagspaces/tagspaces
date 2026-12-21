import UIKit
import Capacitor
import AVFoundation

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        configureAudioSession()
        registerUbiquityContainer()
        return true
    }

    private func registerUbiquityContainer() {
        // Touching the ubiquity URL once at launch makes iOS register the
        // container with iCloud Drive, which is what surfaces the "TagSpaces"
        // folder in the iOS Files app and macOS Finder. Without this, the
        // folder can stay hidden until something in the app first reads/writes.
        DispatchQueue.global(qos: .background).async {
            guard let containerURL = FileManager.default.url(forUbiquityContainerIdentifier: nil) else {
                return
            }
            let documents = containerURL.appendingPathComponent("Documents", isDirectory: true)
            try? FileManager.default.createDirectory(at: documents,
                                                    withIntermediateDirectories: true)
        }
    }

    private func configureAudioSession() {
        // .playAndRecord supports both audiobook playback (continues when screen
        // locks, paired with UIBackgroundModes=audio in Info.plist) and voice-memo
        // recording. .defaultToSpeaker routes playback through the main speaker
        // instead of the earpiece; .allowBluetoothA2DP keeps stereo headphones.
        //
        // We configure the category at launch but deliberately DO NOT call
        // setActive(true) here. Activating an exclusive (.playAndRecord) session
        // at launch immediately interrupts other apps' audio — it stopped
        // CarPlay/music the moment TagSpaces was opened, before playing anything.
        // The system activates the session on demand when WebView audio actually
        // starts (or a voice note records), so TagSpaces takes over only when it
        // really plays, and other audio resumes once it stops.
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord,
                                    mode: .default,
                                    options: [.defaultToSpeaker, .allowBluetoothA2DP])
        } catch {
            CAPLog.print("Failed to configure AVAudioSession: \(error)")
        }
    }
}
