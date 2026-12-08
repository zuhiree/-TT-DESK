'use strict';
// Pro skins: who may install them. This file only defines the contract and the current default.
//
// SkinEntitlementService (interface)
//   async status()            -> { provider, signedIn, plan: 'free'|'pro'|null, verified }
//   isEntitled(skin)          -> boolean   (free skins: always true)
//   async resolveDownload(skin) -> { url, sha256 } | null
//                                null means "locked": the skin is shown but cannot be installed.
//
// Why nothing is decided on the computer: anything the app checks locally can be patched out, so a
// real Pro system must be enforced by a server. The intended integration (not implemented yet):
//   1. The user signs in or enters a licence in TT Desk; the app keeps only an opaque session token
//      in the operating system's secure storage (Keychain / Credential Manager via safeStorage).
//   2. resolveDownload(skin) calls the licence server (HTTPS) with that token and the skin id.
//   3. The server checks the purchase and answers with a short-lived signed download URL and the
//      package SHA-256. Pro packages are never listed with a public download URL in any catalog.
//   4. The app downloads and validates the package exactly like a free skin.
// No payment code, keys or secrets belong in this repository or in the app.

class SkinEntitlementService {
  get name() {
    return 'abstract';
  }

  async status() {
    throw new Error('SkinEntitlementService.status() not implemented');
  }

  isEntitled() {
    throw new Error('SkinEntitlementService.isEntitled() not implemented');
  }

  async resolveDownload() {
    throw new Error('SkinEntitlementService.resolveDownload() not implemented');
  }
}

// Default until a licence server exists: free skins install normally, Pro skins stay locked.
class LockedProEntitlements extends SkinEntitlementService {
  get name() {
    return 'none';
  }

  async status() {
    return { provider: this.name, signedIn: false, plan: null, verified: false };
  }

  isEntitled(skin) {
    return !!skin && skin.tier !== 'pro';
  }

  async resolveDownload(skin) {
    if (!this.isEntitled(skin) || !skin.download) return null;
    return { url: skin.download, sha256: skin.sha256 };
  }
}

module.exports = { SkinEntitlementService, LockedProEntitlements };
