import UIKit
import WebKit

/// Igra preko cijelog zaslona, bez pomicanja, zumiranja i traka preglednika.
final class GameViewController: UIViewController, WKNavigationDelegate {
    private lazy var web: WKWebView = {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(GameFiles(), forURLScheme: GameFiles.scheme)
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsInlineMediaPlayback = true
        // Igra po ovome zna da već radi preko cijelog zaslona i ne nudi dodavanje na početni zaslon.
        config.applicationNameForUserAgent = "MinecodeApp"
        return WKWebView(frame: .zero, configuration: config)
    }()

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { false }
    /// Prvi potez od ruba pripada igri, da palac na palici slučajno ne zatvori aplikaciju.
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }

    override func loadView() {
        let color = UIColor(named: "Podloga")
        web.backgroundColor = color
        web.scrollView.backgroundColor = color
        web.isOpaque = false
        web.scrollView.isScrollEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsLinkPreview = false
        web.navigationDelegate = self
        view = web
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        // Tijekom igre bez dodira (npr. čekanja jutra) zaslon se ne smije ugasiti.
        UIApplication.shared.isIdleTimerDisabled = true
        web.load(URLRequest(url: GameFiles.home))
        #if targetEnvironment(simulator)
        SelfCheck.run(in: web)
        #endif
    }

    /// iOS pri manjku memorije ugasi samo web-proces; bez ovoga bi ostao prazan zaslon.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.load(URLRequest(url: GameFiles.home))
    }
}
