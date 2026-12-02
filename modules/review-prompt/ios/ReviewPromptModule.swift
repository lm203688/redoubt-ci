import ExpoModulesCore
import StoreKit
import UIKit

// Rating prompt shared by every app in the portfolio.
//
// The app reports two facts only: an open happened, and a record was completed.
// This module keeps the tally in UserDefaults, decides whether it is fair to ask
// (3 opens + 1 completed record, at most once every 120 days), and hands the
// actual sheet to StoreKit, which may still stay silent.
public class ReviewPromptModule: Module {
  private static let keyOpens = "rv.opens"
  private static let keyValues = "rv.values"
  private static let keyLastPrompt = "rv.lastPrompt"

  public func definition() -> ModuleDefinition {
    Name("ReviewPrompt")

    Function("noteOpen") { () -> Bool in
      return self.tallyAndMaybeAsk(isValue: false)
    }

    Function("noteValue") { () -> Bool in
      return self.tallyAndMaybeAsk(isValue: true)
    }
  }

  private func tallyAndMaybeAsk(isValue: Bool) -> Bool {
    let d = UserDefaults.standard
    if isValue {
      d.set(d.integer(forKey: Self.keyValues) + 1, forKey: Self.keyValues)
    } else {
      d.set(d.integer(forKey: Self.keyOpens) + 1, forKey: Self.keyOpens)
    }

    guard d.integer(forKey: Self.keyOpens) >= 3, d.integer(forKey: Self.keyValues) >= 1 else { return false }
    if let last = d.object(forKey: Self.keyLastPrompt) as? Date,
       Date().timeIntervalSince(last) < 120 * 86400 {
      return false
    }
    d.set(Date(), forKey: Self.keyLastPrompt)

    DispatchQueue.main.async {
      if #available(iOS 16.0, *) {
        let scene = UIApplication.shared.connectedScenes
          .compactMap { $0 as? UIWindowScene }
          .first { $0.activationState == .foregroundActive }
        if let scene = scene {
          AppStore.requestReview(in: scene)
        }
      } else {
        SKStoreReviewController.requestReview()
      }
    }
    return true
  }
}
