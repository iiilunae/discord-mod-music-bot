"use strict";

const { Ytdl } = require("@distube/ytdl-core");
const ytSearch = require("yt-search");
const GuildPlayer = require("./GuildPlayer");

const ytdl = new Ytdl();

/**
 * Object-Oriented Music Service
 * Orchestrates guild players and YouTube searches.
 */
class MusicService {
  constructor() {
    this.players = new Map();
  }

  getPlayer(guildId) {
    return this.players.get(guildId) || null;
  }

  async getOrCreatePlayer(guild, voiceChannel, textChannel) {
    let player = this.getPlayer(guild.id);
    if (!player) {
      player = new GuildPlayer(this, guild, voiceChannel, textChannel);
      await player.initialize();
      this.players.set(guild.id, player);
    }
    return player;
  }

  removePlayer(guildId) {
    this.players.delete(guildId);
  }

  async searchSong(query) {
    const cleanQuery = query.trim();

    // 1. Direct YouTube URL Resolution
    const isYoutubeUrl = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\/.+$/i.test(cleanQuery);

    if (isYoutubeUrl) {
      try {
        const info = await ytdl.getInfo(cleanQuery);
        const details = info.videoDetails;
        const durSec = parseInt(details.lengthSeconds || "0", 10);
        const min = Math.floor(durSec / 60);
        const sec = durSec % 60;
        return {
          title: details.title,
          url: details.video_url || cleanQuery,
          duration: `${min}:${sec < 10 ? "0" + sec : sec}`,
          thumbnail: details.thumbnails?.[details.thumbnails.length - 1]?.url || details.thumbnails?.[0]?.url || null,
          author: details.author?.name || "YouTube",
        };
      } catch (err) {
        console.warn("[MUSIC-SERVICE] ytdl.getInfo fallback on URL:", err.message);
      }
    }

    // 2. Keyword Search Resolution
    try {
      const res = await ytSearch(cleanQuery);
      if (res && res.videos && res.videos.length > 0) {
        const v = res.videos[0];
        return {
          title: v.title,
          url: v.url,
          duration: v.timestamp || `${Math.floor(v.seconds / 60)}:${v.seconds % 60}`,
          thumbnail: v.thumbnail || v.image,
          author: v.author?.name || "YouTube",
        };
      }
    } catch (err) {
      console.error("[MUSIC-SERVICE] Search error:", err.message);
    }

    return null;
  }
}

const musicService = new MusicService();
module.exports = musicService;
