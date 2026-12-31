"use strict";

const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  NoSubscriberBehavior,
  entersState,
  StreamType,
} = require("@discordjs/voice");
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const { Ytdl } = require("@distube/ytdl-core");
const { COLOR_EMERALD, COLOR_DANGER, COLOR_INFO } = require("../utils/constants");

const ytdl = new Ytdl();

/**
 * Object-Oriented Guild Music Player
 * Encapsulates voice connection, audio player state, queue, and dashboard.
 */
class GuildPlayer {
  constructor(service, guild, voiceChannel, textChannel) {
    this.service = service;
    this.guild = guild;
    this.voiceChannel = voiceChannel;
    this.textChannel = textChannel;

    this.queue = [];
    this.currentSong = null;
    this.isPlaying = false;
    this.isLooping = false;
    this.idleTimer = null;
    this.dashboardMessage = null;

    this.connection = null;
    this.player = null;
  }

  async initialize() {
    this.connection = joinVoiceChannel({
      channelId: this.voiceChannel.id,
      guildId: this.guild.id,
      adapterCreator: this.guild.voiceAdapterCreator,
      selfDeaf: true,
      selfMute: false,
    });

    this.player = createAudioPlayer({
      behaviors: {
        noSubscriber: NoSubscriberBehavior.Play,
        maxMissedFrames: Math.round(5000 / 20),
      },
    });

    this.setupListeners();
    this.connection.subscribe(this.player);

    try {
      await entersState(this.connection, VoiceConnectionStatus.Ready, 20000);
      return true;
    } catch (err) {
      console.error(`[GUILD-PLAYER] Connection failed in ${this.guild.name}:`, err.message);
      this.destroy();
      throw new Error("تعذر إكمال الاتصال بالقناة الصوتية في غضون 20 ثانية.");
    }
  }

  setupListeners() {
    this.player.on(AudioPlayerStatus.Idle, () => {
      if (this.isLooping && this.currentSong) {
        this.playStream(this.currentSong);
      } else {
        this.currentSong = null;
        this.isPlaying = false;
        this.playNext();
      }
    });

    this.player.on("error", (error) => {
      console.error(`[GUILD-PLAYER] Audio player error in ${this.guild.name}:`, error.message);
      if (this.textChannel) {
        this.textChannel.send({
          embeds: [
            new EmbedBuilder()
              .setColor(COLOR_DANGER)
              .setDescription(`❌ حدث خطأ أثناء بث المقطع: \`${error.message}\`. جاري تشغيل التالي...`),
          ],
        }).catch(() => {});
      }
      this.playNext();
    });

    this.connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([
          entersState(this.connection, VoiceConnectionStatus.Signalling, 5000),
          entersState(this.connection, VoiceConnectionStatus.Connecting, 5000),
        ]);
      } catch (_) {
        this.destroy();
      }
    });
  }

  async playStream(song) {
    try {
      const stream = ytdl.download(song.url, {
        filter: { hasAudio: true, hasVideo: false },
        highWaterMark: 1 << 25,
        dlChunkSize: 0,
      });

      stream.on("error", (err) => {
        console.error("[STREAM-ERROR]", err.message);
      });

      const resource = createAudioResource(stream, {
        inputType: StreamType.Arbitrary,
        inlineVolume: true,
      });

      if (resource.volume) {
        resource.volume.setVolume(0.85);
      }

      this.player.play(resource);
      this.isPlaying = true;
      this.currentSong = song;
    } catch (err) {
      console.error("[GUILD-PLAYER] Stream creation error:", err.message);
      if (this.textChannel) {
        this.textChannel.send({
          embeds: [
            new EmbedBuilder()
              .setColor(COLOR_DANGER)
              .setDescription(`❌ تعذر تشغيل [${song.title}](${song.url}): \`${err.message}\``),
          ],
        }).catch(() => {});
      }
      this.playNext();
    }
  }

  async playNext() {
    if (this.queue.length === 0) {
      this.isPlaying = false;
      this.currentSong = null;

      if (this.idleTimer) clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => {
        if (!this.isPlaying && this.queue.length === 0) {
          if (this.textChannel) {
            this.textChannel.send({
              embeds: [
                new EmbedBuilder()
                  .setColor(COLOR_INFO)
                  .setDescription("👋 تم مغادرة القناة الصوتية تلقائياً لعدم وجود مقاطع في قائمة الانتظار."),
              ],
            }).catch(() => {});
          }
          this.destroy();
        }
      }, 180000);
      return;
    }

    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }

    const nextSong = this.queue.shift();
    await this.playStream(nextSong);

    const payload = this.buildDashboard();
    if (this.textChannel) {
      this.textChannel.send(payload).then((msg) => {
        this.dashboardMessage = msg;
      }).catch(() => {});
    }
  }

  enqueue(song) {
    this.queue.push(song);
    return this.queue.length;
  }

  togglePause() {
    if (this.isPlaying) {
      this.player.pause();
      this.isPlaying = false;
    } else {
      this.player.unpause();
      this.isPlaying = true;
    }
    return !this.isPlaying;
  }

  skip() {
    if (!this.currentSong) return null;
    const skipped = this.currentSong;
    this.player.stop();
    return skipped;
  }

  toggleLoop() {
    this.isLooping = !this.isLooping;
    return this.isLooping;
  }

  buildDashboard() {
    const current = this.currentSong;
    const isPaused = !this.isPlaying;
    const nextInLine = this.queue[0];

    const embed = new EmbedBuilder()
      .setTitle("🎶 لوحة تحكم الموسيقى | MUSIC DASHBOARD")
      .setColor(COLOR_EMERALD)
      .setDescription(
        current
          ? `🎵 **المقطع الصوتي الحالي:**\n[**${current.title}**](${current.url})\n\n` +
            `📻 **القناة الصوتية:** <#${this.voiceChannel.id}>\n` +
            `👤 **طلب بواسطة:** <@${current.requester.id}>\n` +
            `⏱️ **المدة:** \`${current.duration}\`\n` +
            `📡 **المصدر:** \`${current.author}\`\n\n` +
            `🔁 **وضع التكرار (Loop):** ${this.isLooping ? "`مفعّل 🔁`" : "`معطّل ❌`"}\n` +
            `⚡ **حالة التشغيل:** ${isPaused ? "`متوقف مؤقتاً ⏸️`" : "`قيد التشغيل الآن ▶️`"}\n\n` +
            `📋 **التالي في الانتظار:** ${nextInLine ? `[${nextInLine.title}](${nextInLine.url})` : "`لا توجد مقاطع أخرى قادمة`"}`
          : "📭 لا يوجد أي مقطع قيد التشغيل حالياً."
      )
      .setThumbnail(current ? current.thumbnail : this.guild.iconURL())
      .setFooter({ text: "متاح لجميع الأعضاء • تحكم عبر الأزرار التفاعلية بالأسفل" })
      .setTimestamp();

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("music_btn_playpause")
        .setLabel(isPaused ? "استئناف" : "إيقاف مؤقت")
        .setStyle(isPaused ? ButtonStyle.Success : ButtonStyle.Primary)
        .setEmoji(isPaused ? "▶️" : "⏸️"),

      new ButtonBuilder()
        .setCustomId("music_btn_skip")
        .setLabel("تخطي")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji("⏭️"),

      new ButtonBuilder()
        .setCustomId("music_btn_loop")
        .setLabel(this.isLooping ? "إلغاء التكرار" : "تكرار (Loop)")
        .setStyle(this.isLooping ? ButtonStyle.Success : ButtonStyle.Secondary)
        .setEmoji("🔁"),

      new ButtonBuilder()
        .setCustomId("music_btn_queue")
        .setLabel(`القائمة (${this.queue.length})`)
        .setStyle(ButtonStyle.Secondary)
        .setEmoji("📋"),

      new ButtonBuilder()
        .setCustomId("music_btn_stop")
        .setLabel("إيقاف وخروج")
        .setStyle(ButtonStyle.Danger)
        .setEmoji("⏹️")
    );

    return {
      embeds: [embed],
      components: [row],
    };
  }

  buildQueueEmbed() {
    const current = this.currentSong;
    const upcoming = this.queue.slice(0, 10);

    let desc = "";
    if (current) {
      desc += `🎧 **المقطع الحالي:**\n[${current.title}](${current.url}) | \`${current.duration}\` | <@${current.requester.id}>\n`;
      desc += `🔁 **التكرار:** ${this.isLooping ? "`مفعّل 🔁`" : "`معطّل ❌`"}\n\n`;
    }

    if (upcoming.length > 0) {
      desc += `📋 **المقاطع القادمة في قائمة الانتظار (${this.queue.length} إجمالي):**\n`;
      upcoming.forEach((s, idx) => {
        desc += `**${idx + 1}.** [${s.title}](${s.url}) | \`${s.duration}\` | <@${s.requester.id}>\n`;
      });
      if (this.queue.length > 10) {
        desc += `\n... وهناك **${this.queue.length - 10}** مقاطع إضافية.`;
      }
    } else {
      desc += "✨ لا توجد مقاطع قادمة في القائمة حالياً.";
    }

    return new EmbedBuilder()
      .setTitle("🎶 قائمة الانتظار | Music Queue")
      .setColor(COLOR_INFO)
      .setDescription(desc)
      .setFooter({ text: `سيرفر ${this.guild.name}` })
      .setTimestamp();
  }

  destroy() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.player) this.player.stop();
    if (this.connection) {
      try {
        this.connection.destroy();
      } catch (_) {}
    }
    this.service.removePlayer(this.guild.id);
  }
}

module.exports = GuildPlayer;
