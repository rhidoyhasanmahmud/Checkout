// Convenience controls in the stock UI. No secret, wallet address or biometric
// identifier is persisted here. Clearing tab storage clears the cooldown.
const key = "checkout.pin.failures";
export const matchLifetimeMs = 60_000;

export function requireCurrentMatch(match, profile, now) {
  if (!match || match.profile !== profile || now < match.at || now - match.at >= matchLifetimeMs)
    throw new Error("Scan again. The match expired or the enrolled profile changed.");
}

export function checkCooldown(storage, now) {
  const state = JSON.parse(storage.getItem(key) ?? "null");
  if (!state) return;
  if (state.until > now)
    throw new Error("Wait " + Math.ceil((state.until - now) / 1000) + " seconds before retrying.");
  if (state.until) storage.removeItem(key);
}

export function recordPinResult(storage, correct, now) {
  if (correct) return storage.removeItem(key);
  const attempts = (JSON.parse(storage.getItem(key) ?? "null")?.attempts ?? 0) + 1;
  storage.setItem(key, JSON.stringify({ attempts, until: attempts >= 5 ? now + 30_000 : 0 }));
}

export function normalizeMailbox(mailbox) {
  const value = mailbox.trim();
  const [local, domain, ...rest] = value.split("@");
  if (
    !local ||
    !domain ||
    rest.length ||
    local.length > 64 ||
    value.length > 254 ||
    !/^[A-Za-z0-9_+%-]+(?:\.[A-Za-z0-9_+%-]+)*$/.test(local) ||
    !domain.includes(".") ||
    domain.split(".").some((part) => !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(part))
  )
    throw new Error("Use a supported ASCII test mailbox with a complete domain.");
  return value.toLowerCase();
}
