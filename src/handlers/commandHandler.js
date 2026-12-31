"use strict";

const fs = require("fs");
const path = require("path");
const { Collection, REST, Routes } = require("discord.js");

function loadCommands(client) {
  client.commands = new Collection();
  const commandsPath = path.join(__dirname, "../commands");
  const slashCommandsArray = [];

  function readDirRecursive(dir) {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const fullPath = path.join(dir, file);
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        readDirRecursive(fullPath);
      } else if (file.endsWith(".js")) {
        try {
          const command = require(fullPath);
          if (command.data && command.execute) {
            client.commands.set(command.data.name, command);
            slashCommandsArray.push(command.data.toJSON());
            console.log(`[COMMANDS] Loaded command: /${command.data.name}`);
          }
        } catch (err) {
          console.error(`[COMMANDS] Failed to load ${fullPath}:`, err);
        }
      }
    }
  }

  readDirRecursive(commandsPath);
  client.slashCommandsData = slashCommandsArray;
}

async function registerSlashCommands(client) {
  if (!client.slashCommandsData || client.slashCommandsData.length === 0) {
    console.warn("[SLASH] No slash commands to register.");
    return;
  }

  const rest = new REST({ version: "10" }).setToken(process.env.BOT_TOKEN);

  try {
    console.log(`[SLASH] Registering ${client.slashCommandsData.length} global application commands...`);
    await rest.put(
      Routes.applicationCommands(client.user.id),
      { body: client.slashCommandsData }
    );
    console.log("[SLASH] Successfully registered all slash commands globally!");
  } catch (error) {
    console.error("[SLASH] Error registering slash commands:", error);
  }
}

module.exports = {
  loadCommands,
  registerSlashCommands,
};
