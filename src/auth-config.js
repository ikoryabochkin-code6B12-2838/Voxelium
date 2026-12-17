// Public application ID from Microsoft Entra app registration.
// This is NOT a password or secret. Never put a Client Secret in a desktop app.
module.exports = Object.freeze({
  clientId: "PASTE_MICROSOFT_CLIENT_ID_HERE",
  authority: "https://login.microsoftonline.com/consumers",
  scopes: ["XboxLive.signin", "offline_access"]
});
