import Capacitor
import UIKit

/// iOS 27 refuses to launch apps without the scene life cycle. The window comes from
/// Main.storyboard (UIApplicationSceneManifest in Info.plist). With scenes, iOS delivers
/// URLs here instead of to the AppDelegate; they are passed on to Capacitor's App plugin.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard !connectionOptions.urlContexts.isEmpty || !connectionOptions.userActivities.isEmpty else {
            return
        }
        // Launched by a URL: the plugins are loaded with the view and would miss it otherwise
        window?.rootViewController?.loadViewIfNeeded()
        open(connectionOptions.urlContexts)
        connectionOptions.userActivities.forEach { self.scene(scene, continue: $0) }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        open(URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity) { _ in }
    }

    private func open(_ contexts: Set<UIOpenURLContext>) {
        for context in contexts {
            var options: [UIApplication.OpenURLOptionsKey: Any] = [.openInPlace: context.options.openInPlace]
            options[.sourceApplication] = context.options.sourceApplication
            options[.annotation] = context.options.annotation
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: options)
        }
    }
}
