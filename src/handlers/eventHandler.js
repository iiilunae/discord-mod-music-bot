"use strict";

const fs = require("fs");
const path = require("path");

function loadEvents(client) {
  const eventsPath = path.join(__dirname, "../events");
  const eventFiles = fs.readdirSync(eventsPath).filter((file) => file.endsWith(".js"));

  for (const file of eventFiles) {
    const fullPath = path.join(eventsPath, file);
    try {
      const event = require(fullPath);
      if (event.name && event.execute) {
        if (event.once) {
          client.once(event.name, (...args) => event.execute(...args, client));
        } else {
          client.on(event.name, (...args) => event.execute(...args, client));
        }
        console.log(`[EVENTS] Loaded event: ${event.name} (${file})`);
      }
    } catch (err) {
      console.error(`[EVENTS] Failed to load event ${file}:`, err);
    }
  }
}

module.exports = {
  loadEvents,
};
