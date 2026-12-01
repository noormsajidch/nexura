
"use strict";

// NEXURA Central Database Stage 10
(function () {
  function connect(userId, request = fetch) {
    if (typeof userId !== "string" || !userId)
      throw Error("Verified account required");

    async function call(method, query="", payload) {
      const options = {
        method,
        credentials:"same-origin",
        cache:"no-store",
        headers:{
          "Content-Type":"application/json",
          "X-Nexura-User":userId
        }
      };

      if (payload !== undefined)
        options.body = JSON.stringify(payload);

      const response = await request(
        "/api/tasks/v2" + query,
        options
      );

      if (!response.ok) {
        const error = new Error(
          "Task synchronization failed"
        );

        error.status = response.status;
        throw error;
      }

      const data = await response.json();

      if (!data.ok)
        throw Error("Invalid sync response");

      return data;
    }

    async function readAll() {
      const records = new Map();
      const cursors = new Set();
      let cursor = "";

      do {
        const query = cursor
          ? "?after=" + encodeURIComponent(cursor)
          : "";

        const page = await call("GET",query);

        if (!Array.isArray(page.tasks))
          throw Error("Invalid task list");

        for (const row of page.tasks) {
          if (typeof row.id !== "string" ||
              !Number.isSafeInteger(row.revision) ||
              row.revision < 1 ||
              records.has(row.id))
            throw Error("Invalid task revision or ID");

          records.set(row.id,row);
        }

        if (page.next_cursor !== null &&
            (typeof page.next_cursor !== "string" ||
             !page.next_cursor))
          throw Error("Invalid pagination cursor");

        cursor = page.next_cursor;

        if (cursor && cursors.has(cursor))
          throw Error("Repeated pagination cursor");

        if (cursor) cursors.add(cursor);

      } while (cursor);

      return Array.from(records.values());
    }

    async function write(task, revision) {
      if (!task || typeof task.id !== "string")
        throw Error("Invalid task");

      if (!Number.isSafeInteger(revision) ||
          revision < 0 ||
          revision >= Number.MAX_SAFE_INTEGER)
        throw Error("Explicit revision required");

      const result = await call(
        revision === 0 ? "POST" : "PUT",
        "",
        {
          id:task.id,
          revision,
          task_data:task
        }
      );

      if (result.id !== task.id ||
          result.revision !== revision+1)
        throw Error("Invalid saved revision");

      return result;
    }

    return Object.freeze({readAll,write});
  }

  window.NexuraTaskTransport =
    Object.freeze({connect});
})();
