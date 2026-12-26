#if targetEnvironment(simulator)
import Foundation
import WebKit

/// Provjera na GitHubu: u simulatoru stvara svijet i ispisuje ishod. Ne ulazi u aplikaciju za uređaj.
enum SelfCheck {
    private static let script = """
    const problems = [];
    addEventListener('error', (e) => problems.push(String(e.message)));
    addEventListener('unhandledrejection', (e) => problems.push(String(e.reason)));
    const until = async (what, test) => {
      document.title = what;
      for (let i = 0; i < 1200; i++) {
        if (test()) return;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error('isteklo čekanje: ' + what + ' ' + problems.join(' | '));
    };
    const id = (name) => document.querySelector(`[data-testid="${name}"]`);
    const screen = () => document.querySelector('#sucelje')?.dataset.screen;
    await until('izbornik', () => id('btn-new-world'));
    id('btn-new-world').click();
    await until('obrazac', () => id('btn-create'));
    id('btn-create').click();
    await until('igra', () => screen() === 'game');
    document.title = 'mjerenje';
    let frames = 0;
    const start = performance.now();
    await new Promise((done) => {
      const tick = () => { frames++; performance.now() - start < 5000 ? requestAnimationFrame(tick) : done(); };
      requestAnimationFrame(tick);
    });
    const worlds = await new Promise((done, fail) => {
      const open = indexedDB.open('minecode');
      open.onerror = () => fail(open.error);
      open.onsuccess = () => {
        const all = open.result.transaction('worlds').objectStore('worlds').count();
        all.onsuccess = () => { done(all.result); open.result.close(); };
      };
    });
    return `u igri; ${innerWidth}x${innerHeight}; ${Math.round(frames / 5)} FPS; svjetova: ${worlds}; greške: ${problems.join(' | ') || 'nema'}`;
    """

    /// Datoteka umjesto ispisa, jer `simctl` ispis aplikacije zadržava do njezina kraja.
    private static let log = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("provjera.log")

    private static func report(_ line: String) {
        let old = (try? String(contentsOf: log, encoding: .utf8)) ?? ""
        try? (old + line + "\n").write(to: log, atomically: true, encoding: .utf8)
    }

    @MainActor
    static func run(in web: WKWebView) {
        guard ProcessInfo.processInfo.arguments.contains("-provjera") else { return }
        report("aplikacija pokrenuta")
        Task {
            while web.isLoading || web.url == nil { try? await Task.sleep(nanoseconds: 200_000_000) }
            report("stranica učitana: \(web.url?.absoluteString ?? "")")
            do {
                let result = try await web.callAsyncJavaScript(script, contentWorld: .page)
                report("PROVJERA USPJELA: \(result ?? "")")
            } catch {
                report("PROVJERA PALA: \((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error)")
            }
        }
        Task {
            while true {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                report("korak: \(web.title ?? "nepoznat"), učitavanje: \(web.isLoading)")
            }
        }
    }
}
#endif
