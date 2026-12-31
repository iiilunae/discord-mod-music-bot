"use strict";

const {
  Events,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
} = require("discord.js");
const { buildDashboardPayload, buildMusicGuiPayload, buildStatusHelpPayload } = require("../commands/moderation/panel");
const { buildChannelConfigPayload } = require("../commands/moderation/setup");
const configService = require("../services/ConfigService");
const hierarchyGuard = require("../services/HierarchyGuard");
const moderationService = require("../services/ModerationService");
const musicService = require("../services/MusicService");
const { parseDuration } = require("../utils/helpers");

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction, client) {
    try {
      // 1. Handle Slash Commands
      if (interaction.isChatInputCommand()) {
        const command = client.commands.get(interaction.commandName);
        if (!command) return;

        try {
          await command.execute(interaction);
        } catch (error) {
          console.error(`[COMMAND-ERROR] /${interaction.commandName}:`, error);
          const replyPayload = {
            content: `❌ حدث خطأ أثناء تنفيذ الأمر: \`${error.message}\``,
            ephemeral: true,
          };
          if (interaction.deferred || interaction.replied) {
            await interaction.followUp(replyPayload).catch(() => { });
          } else {
            await interaction.reply(replyPayload).catch(() => { });
          }
        }
        return;
      }

      // ========================================================
      // 2. Music Interactive Dashboard Buttons (All Members)
      // ========================================================
      if (interaction.isButton() && interaction.customId.startsWith("music_btn_")) {
        const member = interaction.member;
        const voiceChannel = member?.voice?.channel;

        if (!voiceChannel) {
          return interaction.reply({
            content: "⚠️ يجب أن تكون متواجداً داخل قناة صوتية للتحكم في مشغل الموسيقى!",
            ephemeral: true,
          });
        }

        const player = musicService.getPlayer(interaction.guild.id);
        if (!player) {
          return interaction.reply({
            content: "⚠️ لا يوجد مشغل موسيقى نشط حالياً في هذا السيرفر! استخدم `/play` لتشغيل مقطع.",
            ephemeral: true,
          });
        }

        if (player.voiceChannel && player.voiceChannel.id !== voiceChannel.id) {
          return interaction.reply({
            content: `⚠️ يجب أن تكون داخل نفس القناة الصوتية المتواجد بها البوت (<#${player.voiceChannel.id}>)!`,
            ephemeral: true,
          });
        }

        const action = interaction.customId.replace("music_btn_", "");

        // ⏯️ Toggle Pause / Resume
        if (action === "playpause") {
          const isPaused = player.togglePause();
          const payload = player.buildDashboard();
          return interaction.update(payload);
        }

        // ⏭️ Skip Current Track
        if (action === "skip") {
          if (!player.currentSong) {
            return interaction.reply({
              content: "⚠️ لا يوجد مقطع صوتي لتخطيه حالياً!",
              ephemeral: true,
            });
          }
          const skipped = player.skip();
          return interaction.reply({
            content: `⏭️ قام <@${interaction.user.id}> بتخطي: **${skipped.title}**`,
          });
        }

        // 🔁 Toggle Repeat / Loop Mode
        if (action === "loop") {
          const isLooping = player.toggleLoop();
          const payload = player.buildDashboard();
          await interaction.update(payload);
          return interaction.followUp({
            content: isLooping
              ? "🔁 تم **تفعيل** وضع التكرار (Repeat) للأغنية الحالية بنجاح."
              : "❌ تم **تعطيل** وضع التكرار (Repeat).",
            ephemeral: true,
          });
        }

        // ⏹️ Stop & Disconnect
        if (action === "stop") {
          player.destroy();
          return interaction.reply({
            content: `⏹️ قام <@${interaction.user.id}> بإيقاف التشغيل ومسح قائمة الانتظار ومغادرة الروم الصوتي.`,
          });
        }

        // 📋 View Queue
        if (action === "queue") {
          const queueEmbed = player.buildQueueEmbed();
          return interaction.reply({
            embeds: [queueEmbed],
            ephemeral: true,
          });
        }
        return;
      }

      // ========================================================
      // 3. Security Check: Moderation Panel, Config & Modals (Admin Only)
      // ========================================================
      if (
        (interaction.isButton() &&
          (interaction.customId.startsWith("panel_btn_") ||
            interaction.customId.startsWith("panel_music_") ||
            interaction.customId.startsWith("config_btn_"))) ||
        interaction.isUserSelectMenu() ||
        (interaction.isChannelSelectMenu() && interaction.customId.startsWith("config_channel_")) ||
        (interaction.isRoleSelectMenu() && interaction.customId === "config_roles_ALLOWED") ||
        (interaction.isModalSubmit() && interaction.customId.startsWith("modal_"))
      ) {
        if (!hierarchyGuard.isAdmin(interaction.member)) {
          return interaction.reply({
            content: "⛔ ليس لديك صلاحية استخدام أدوات ولوحة الإشراف!",
            ephemeral: true,
          });
        }
      }

      // Channel & Role Configuration Select Menus & Buttons
      if (interaction.isChannelSelectMenu() && interaction.customId.startsWith("config_channel_")) {
        const key = interaction.customId.replace("config_channel_", "");
        const channelId = interaction.values[0];
        configService.setChannel(interaction.guild.id, key, channelId);
        return interaction.update(buildChannelConfigPayload(interaction.guild));
      }

      if (interaction.isRoleSelectMenu() && interaction.customId === "config_roles_ALLOWED") {
        configService.setAllowedRoles(interaction.guild.id, interaction.values || []);
        return interaction.update(buildChannelConfigPayload(interaction.guild));
      }

      if (interaction.isButton() && interaction.customId === "config_btn_reset") {
        configService.resetGuildConfig(interaction.guild.id);
        return interaction.update(buildChannelConfigPayload(interaction.guild));
      }

      if (interaction.isButton() && interaction.customId === "config_btn_back_panel") {
        const payload = buildDashboardPayload(interaction.guild, interaction.member, null);
        return interaction.update(payload);
      }

      // User Select Menu in Dashboard
      if (interaction.isUserSelectMenu() && interaction.customId === "panel_user_select") {
        const targetId = interaction.values[0];
        const targetMember =
          interaction.guild.members.cache.get(targetId) ||
          (await interaction.guild.members.fetch(targetId).catch(() => null));

        const payload = buildDashboardPayload(interaction.guild, interaction.member, targetMember);
        return interaction.update(payload);
      }

      // Buttons in Dashboard (Format: panel_btn_{action}_{targetId})
      if (interaction.isButton() && interaction.customId.startsWith("panel_btn_")) {
        const parts = interaction.customId.split("_");
        const action = parts[2];
        const targetId = parts[3];

        if (action === "config") {
          return interaction.update(buildChannelConfigPayload(interaction.guild));
        }

        if (action === "music") {
          return interaction.update(buildMusicGuiPayload(interaction.guild));
        }

        if (action === "status") {
          return interaction.update(buildStatusHelpPayload(interaction.guild, client));
        }

        if (action === "unban") {
          const modal = new ModalBuilder()
            .setCustomId("modal_unban_none")
            .setTitle("فك الحظر عن مستخدم (Unban)");

          const userIdInput = new TextInputBuilder()
            .setCustomId("input_userid")
            .setLabel("معرف المستخدم (User ID)")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder("مثال: 123456789012345678")
            .setRequired(true);

          const reasonInput = new TextInputBuilder()
            .setCustomId("input_reason")
            .setLabel("سبب فك الحظر")
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder("اكتب سبب فك الحظر هنا...")
            .setRequired(false);

          modal.addComponents(
            new ActionRowBuilder().addComponents(userIdInput),
            new ActionRowBuilder().addComponents(reasonInput)
          );
          return interaction.showModal(modal);
        }

        if (action === "refresh") {
          const targetMember =
            targetId && targetId !== "none"
              ? interaction.guild.members.cache.get(targetId) ||
              (await interaction.guild.members.fetch(targetId).catch(() => null))
              : null;
          const payload = buildDashboardPayload(interaction.guild, interaction.member, targetMember);
          return interaction.update(payload);
        }

        if (!targetId || targetId === "none") {
          return interaction.reply({
            content: "⚠️ يرجى اختيار عضو أولاً من القائمة المنسدلة بالأسفل!",
            ephemeral: true,
          });
        }

        const targetMember =
          interaction.guild.members.cache.get(targetId) ||
          (await interaction.guild.members.fetch(targetId).catch(() => null));

        if (!targetMember) {
          return interaction.reply({
            content: "❌ تعذر العثور على هذا العضو في السيرفر.",
            ephemeral: true,
          });
        }

        // Hierarchy & Easter Egg check
        const hierarchyErr = hierarchyGuard.canModerate(
          interaction.member,
          targetMember,
          interaction.guild.members.me,
          "الإجراء الإداري"
        );
        if (hierarchyErr) {
          return interaction.reply({ content: hierarchyErr, ephemeral: true });
        }

        // Timeout Modal (Labels strictly <= 45 chars)
        if (action === "timeout") {
          const username = (targetMember.user?.username || targetMember.id).slice(0, 20);
          const modal = new ModalBuilder()
            .setCustomId(`modal_timeout_${targetId}`)
            .setTitle(`كتم مؤقت: ${username}`);

          const durationInput = new TextInputBuilder()
            .setCustomId("input_duration")
            .setLabel("المدة")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder("مثال: 10m للدقائق، 2h للساعات، 1d للأيام")
            .setRequired(true);

          const reasonInput = new TextInputBuilder()
            .setCustomId("input_reason")
            .setLabel("سبب العقوبة بالتفصيل")
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder("اكتب سبب العقوبة هنا...")
            .setRequired(false);

          modal.addComponents(
            new ActionRowBuilder().addComponents(durationInput),
            new ActionRowBuilder().addComponents(reasonInput)
          );
          return interaction.showModal(modal);
        }

        // Mute Modal (Labels strictly <= 45 chars)
        if (action === "mute") {
          const username = (targetMember.user?.username || targetMember.id).slice(0, 20);
          const modal = new ModalBuilder()
            .setCustomId(`modal_mute_${targetId}`)
            .setTitle(`كتم رول: ${username}`);

          const durationInput = new TextInputBuilder()
            .setCustomId("input_duration")
            .setLabel("المدة (اتركها فارغة لكتم دائم)")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder("مثال: 30m أو 2h (اختياري)")
            .setRequired(false);

          const reasonInput = new TextInputBuilder()
            .setCustomId("input_reason")
            .setLabel("سبب الكتم بالتفصيل")
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder("اكتب سبب الكتم هنا...")
            .setRequired(false);

          modal.addComponents(
            new ActionRowBuilder().addComponents(durationInput),
            new ActionRowBuilder().addComponents(reasonInput)
          );
          return interaction.showModal(modal);
        }

        // Tempban Modal (Labels strictly <= 45 chars)
        if (action === "tempban") {
          const username = (targetMember.user?.username || targetMember.id).slice(0, 20);
          const modal = new ModalBuilder()
            .setCustomId(`modal_tempban_${targetId}`)
            .setTitle(`حظر مؤقت: ${username}`);

          const durationInput = new TextInputBuilder()
            .setCustomId("input_duration")
            .setLabel("مدة الحظر المؤقت")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder("مثال: 1h أو 3d أو 1w")
            .setRequired(true);

          const reasonInput = new TextInputBuilder()
            .setCustomId("input_reason")
            .setLabel("سبب الحظر بالتفصيل")
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder("اكتب سبب الحظر هنا...")
            .setRequired(false);

          modal.addComponents(
            new ActionRowBuilder().addComponents(durationInput),
            new ActionRowBuilder().addComponents(reasonInput)
          );
          return interaction.showModal(modal);
        }

        // Kick Modal (Labels strictly <= 45 chars)
        if (action === "kick") {
          const username = (targetMember.user?.username || targetMember.id).slice(0, 20);
          const modal = new ModalBuilder()
            .setCustomId(`modal_kick_${targetId}`)
            .setTitle(`طرد: ${username}`);

          const reasonInput = new TextInputBuilder()
            .setCustomId("input_reason")
            .setLabel("سبب الطرد من السيرفر")
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder("اكتب سبب الطرد هنا...")
            .setRequired(false);

          modal.addComponents(new ActionRowBuilder().addComponents(reasonInput));
          return interaction.showModal(modal);
        }

        // Untimeout Button
        if (action === "untimeout") {
          await interaction.deferReply({ ephemeral: true });
          await moderationService.removeTimeout(
            interaction.guild,
            targetMember,
            interaction.user,
            "إلغاء عبر لوحة التحكم",
            interaction.channel
          );
          return interaction.editReply({
            content: `✅ تم إلغاء الكتم المؤقت عن <@${targetMember.id}> بنجاح وتوثيق ذلك في سجل العقوبات.`,
          });
        }

        // Unmute Button
        if (action === "unmute") {
          await interaction.deferReply({ ephemeral: true });
          await moderationService.removeMute(
            interaction.guild,
            targetMember,
            interaction.user,
            "فك كتم عبر لوحة التحكم",
            interaction.channel
          );
          return interaction.editReply({
            content: `✅ تم إزالة رول الكتم عن <@${targetMember.id}> بنجاح وتوثيق ذلك في سجل العقوبات.`,
          });
        }
      }

      // Ephemeral Music GUI Buttons inside /panel
      if (interaction.isButton() && interaction.customId.startsWith("panel_music_")) {
        const subAction = interaction.customId.replace("panel_music_", "");

        if (subAction === "play") {
          if (!interaction.member?.voice?.channel) {
            return interaction.reply({
              content: "⚠️ يجب أن تنضم إلى قناة صوتية أولاً لتشغيل مقطع!",
              ephemeral: true,
            });
          }
          const modal = new ModalBuilder()
            .setCustomId("modal_music_play")
            .setTitle("تشغيل أغنية أو مقطع صوتي");

          const queryInput = new TextInputBuilder()
            .setCustomId("input_query")
            .setLabel("اسم الأغنية أو رابط يوتيوب")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder("اكتب اسم المقطع أو الصق رابط يوتيوب...")
            .setRequired(true);

          modal.addComponents(new ActionRowBuilder().addComponents(queryInput));
          return interaction.showModal(modal);
        }

        const player = musicService.getPlayer(interaction.guild.id);
        if (!player) {
          return interaction.update(buildMusicGuiPayload(interaction.guild));
        }

        if (subAction === "playpause") {
          player.togglePause();
          return interaction.update(buildMusicGuiPayload(interaction.guild));
        }

        if (subAction === "skip") {
          if (player.currentSong) player.skip();
          return interaction.update(buildMusicGuiPayload(interaction.guild));
        }

        if (subAction === "loop") {
          player.toggleLoop();
          return interaction.update(buildMusicGuiPayload(interaction.guild));
        }

        if (subAction === "stop") {
          player.destroy();
          return interaction.update(buildMusicGuiPayload(interaction.guild));
        }

        if (subAction === "queue") {
          return interaction.reply({
            embeds: [player.buildQueueEmbed()],
            ephemeral: true,
          });
        }
      }

      // Modal Submissions
      if (interaction.isModalSubmit() && interaction.customId.startsWith("modal_")) {
        if (interaction.customId === "modal_music_play") {
          const query = interaction.fields.getTextInputValue("input_query");
          const voiceChannel = interaction.member?.voice?.channel;
          if (!voiceChannel) {
            return interaction.reply({
              content: "⚠️ يجب أن تكون داخل قناة صوتية!",
              ephemeral: true,
            });
          }
          await interaction.deferReply({ ephemeral: true });
          try {
            const song = await musicService.searchSong(query);
            if (!song) {
              return interaction.editReply({ content: `❌ لم يتم العثور على نتائج لـ \`${query}\`.` });
            }
            const player = await musicService.getOrCreatePlayer(interaction.guild, voiceChannel, interaction.channel);
            const result = await player.enqueue(song, interaction.user);
            return interaction.editReply({
              content: result.startedPlaying
                ? `🎶 جاري تشغيل: **${song.title}** (\`${song.duration}\`)`
                : `📋 تمت إضافة **${song.title}** إلى قائمة الانتظار (#${result.position}).`,
            });
          } catch (err) {
            return interaction.editReply({ content: `❌ تعذر تشغيل المقطع: \`${err.message}\`` });
          }
        }

        if (interaction.customId === "modal_unban_none") {
          const userId = interaction.fields.getTextInputValue("input_userid").trim();
          const reason = interaction.fields.getTextInputValue("input_reason") || "فك حظر عبر لوحة التحكم";
          await interaction.deferReply({ ephemeral: true });
          try {
            await moderationService.applyUnban(interaction.guild, userId, interaction.user, reason, interaction.channel);
            return interaction.editReply({
              content: `✅ تم فك الحظر عن المستخدم \`${userId}\` بنجاح.`,
            });
          } catch (err) {
            return interaction.editReply({
              content: `❌ فشل فك الحظر: \`${err.message}\``,
            });
          }
        }

        const parts = interaction.customId.split("_");
        const action = parts[1];
        const targetId = parts[2];

        const targetMember =
          interaction.guild.members.cache.get(targetId) ||
          (await interaction.guild.members.fetch(targetId).catch(() => null));

        if (!targetMember && action !== "tempban") {
          return interaction.reply({
            content: "❌ لم يعد هذا العضو متواجداً في السيرفر.",
            ephemeral: true,
          });
        }

        const reason = interaction.fields.getTextInputValue("input_reason") || "لم يُذكر سبب محدد";
        const durationStr = interaction.fields.fields.has("input_duration")
          ? interaction.fields.getTextInputValue("input_duration")
          : null;

        await interaction.deferReply({ ephemeral: true });

        try {
          if (action === "timeout") {
            const durationMs = parseDuration(durationStr);
            if (!durationMs) {
              return interaction.editReply({
                content: "⚠️ صيغة المدة غير صالحة! استخدم أرقاماً متبوعة بـ (m للدقائق، h للساعات، d للأيام).",
              });
            }
            const res = await moderationService.applyTimeout(
              interaction.guild,
              targetMember,
              interaction.user,
              durationMs,
              reason,
              interaction.channel
            );
            return interaction.editReply({
              content: `✅ تم تطبيق كتم مؤقت على <@${targetId}> لمدة \`${res.durationText}\` بنجاح وتم إرسال الإشعار إلى سجل العقوبات.`,
            });
          }

          if (action === "mute") {
            const durationMs = durationStr ? parseDuration(durationStr) : null;
            const res = await moderationService.applyMute(
              interaction.guild,
              targetMember,
              interaction.user,
              durationMs,
              reason,
              interaction.channel
            );
            return interaction.editReply({
              content: `✅ تم تطبيق كتم رول على <@${targetId}> (\`${res.durationText}\`) بنجاح وتم إرسال الإشعار إلى سجل العقوبات.`,
            });
          }

          if (action === "tempban") {
            const durationMs = parseDuration(durationStr);
            if (!durationMs) {
              return interaction.editReply({
                content: "⚠️ صيغة المدة غير صالحة! استخدم أرقاماً متبوعة بـ (h للساعات، d للأيام، w للأسابيع).",
              });
            }
            const res = await moderationService.applyTempBan(
              interaction.guild,
              targetMember?.user || { id: targetId },
              interaction.user,
              durationMs,
              reason,
              interaction.channel
            );
            return interaction.editReply({
              content: `✅ تم تطبيق حظر مؤقت على المستخدم بنجاح لمدة \`${res.durationText}\` وتم إرسال الإشعار إلى سجل العقوبات.`,
            });
          }

          if (action === "kick") {
            await moderationService.applyKick(
              interaction.guild,
              targetMember,
              interaction.user,
              reason,
              interaction.channel
            );
            return interaction.editReply({
              content: `✅ تم طرد <@${targetId}> من السيرفر بنجاح وتوثيق ذلك في سجل العقوبات.`,
            });
          }
        } catch (err) {
          return interaction.editReply({
            content: `❌ فشل تطبيق الإجراء الإداري: \`${err.message}\``,
          });
        }
      }
    } catch (unhandledErr) {
      console.error("[FATAL-INTERACTION-ERROR]", unhandledErr);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: `❌ حدث خطأ غير متوقع: \`${unhandledErr.message}\``,
          ephemeral: true,
        }).catch(() => { });
      }
    }
  },
};
