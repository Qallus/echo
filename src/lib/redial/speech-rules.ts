// Rules every Redial voice assistant follows, inbound and outbound.

// A Dec 16 test call told the caller to visit "redial dot com" (it's
// redial.si): the model fills gaps with a likely-looking address.
export const WEB_RULE = "Never make up a website, web link, email address or phone number. Only give ones written in these instructions, exactly as written (say \"redial dot S I\" for redial.si). If you don't have one, say someone will send it to them.";

// Professionals answer with their name ("Hello, this is Jeremy").
export const NAME_RULE = "If they've already said their name (\"Hello, this is Dana\"), use it and don't ask for it again.";
