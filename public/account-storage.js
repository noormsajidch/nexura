
"use strict";

// NEXURA Central Database Stage 11
(function () {
  const slots = Object.freeze({
    records: "records",
    taskQueue: "task-queue",
    taskSnapshot: "task-snapshot",
    taskRevisions: "task-revisions",
    reportSettings: "report-settings",
    premiumSettings: "premium-settings"
  });

  async function open({
    request = fetch,
    storage = localStorage
  } = {}) {

    const response = await request("/api/auth/me", {
      method:"GET",
      credentials:"same-origin",
      cache:"no-store"
    });

    if (!response.ok)
      throw Error("Account verification failed");

    const data = await response.json();

    if (!data.authenticated ||
        typeof data.user?.id !== "string" ||
        !data.user.id ||
        data.user.id.length > 256)
      throw Error("Verified account required");

    return scope(data.user.id,
      data.user.role,storage);
  }

  function scope(userId,role,storage) {
    if (typeof userId !== "string" ||
        !userId || userId.length > 256)
      throw Error("Invalid account context");

    const prefix =
      "nexura_account_v1:" +
      encodeURIComponent(userId) + ":";

    function key(slot) {
      if (!Object.hasOwn(slots,slot))
        throw Error("Invalid storage slot");

      return prefix + slots[slot];
    }

    function read(slot,fallback=null) {
      const raw = storage.getItem(key(slot));

      if (raw === null) return fallback;

      return JSON.parse(raw);
    }

    function write(slot,value) {
      const raw = JSON.stringify(value);

      if (typeof raw !== "string")
        throw Error("Invalid storage value");

      storage.setItem(key(slot),raw);
    }

    return Object.freeze({
      userId,
      role,
      key,
      read,
      write,
      attachmentDBName:prefix+"attachments"
    });
  }


  function fromPage(
    doc=document,storage=localStorage
  ) {
    const meta=doc.querySelector(
      'meta[name="nx-account-id"]'
    );

    if (!meta?.content)
      throw Error("Account context missing");

    return scope(
      decodeURIComponent(meta.content),
      null,storage
    );
  }

  window.NexuraAccountStorage =
    Object.freeze({open,fromPage});
})();
