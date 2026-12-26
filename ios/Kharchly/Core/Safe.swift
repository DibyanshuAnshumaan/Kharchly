import Foundation
import Security

/// The iPhone's keychain, for the one thing that must not lie about in a file: the recovery code of Cloud Backup.
/// It stays on this iPhone, can only be read while it's unlocked, and isn't part of any backup.
struct Safe {
    var account: String
    private var item: [CFString: Any] { [kSecClass: kSecClassGenericPassword, kSecAttrService: "com.dibyanshuanshumaan.kharchly.cloud", kSecAttrAccount: account] }
    /// Says whether it is really in there now.
    func keep(_ code: String?) -> Bool {
        SecItemDelete(item as CFDictionary)
        guard let code else { return true }
        var new = item
        new[kSecValueData] = Data(code.utf8); new[kSecAttrAccessible] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(new as CFDictionary, nil) == errSecSuccess && read() == code
    }
    func read() -> String? {
        var ask = item, found: CFTypeRef?
        ask[kSecReturnData] = true
        guard SecItemCopyMatching(ask as CFDictionary, &found) == errSecSuccess, let d = found as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
}
