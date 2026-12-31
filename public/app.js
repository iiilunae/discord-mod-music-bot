/**
 * ModBot Dashboard - Client Logic
 * Real-time moderation & live audit logs
 */

(function () {
  "use strict";

  // State
  let currentGuildId = null;
  let selectedMember = null;
  let selectedDurationMs = 60000; // default 1 min
  let isCustomDuration = false;
  let allLogs = [];
  let currentFilter = "all";
  let isFeedPaused = false;
  let activeTimeouts = [];
  let countdownInterval = null;
  let dmConversations = [];
  let activeDmUserId = null;
  let allGuildChannels = [];
  let chatMode = "dms"; // "dms" | "channels"
  let activeChatChannelId = null;
  let activeChannelMessages = [];
  let replyingTo = null; // { id, author, content }
  let pendingAttachment = null; // { name, dataBase64 }

  const socket = io({ autoConnect: false });

  const authOverlay = document.getElementById("authOverlay");
  const authSetupNote = document.getElementById("authSetupNote");
  const authRedirectPreview = document.getElementById("authRedirectPreview");
  const adminUserPill = document.getElementById("adminUserPill");
  const adminAvatar = document.getElementById("adminAvatar");
  const adminUsername = document.getElementById("adminUsername");

  // Elements
  const botStatusBadge = document.getElementById("botStatusBadge");
  const botStatusText = document.getElementById("botStatusText");
  const pingBadge = document.getElementById("pingBadge");
  const pingValue = document.getElementById("pingValue");
  const guildIcon = document.getElementById("guildIcon");
  const guildName = document.getElementById("guildName");
  const statTotalMembers = document.getElementById("statTotalMembers");
  const statTimedOut = document.getElementById("statTimedOut");
  const statBotTag = document.getElementById("statBotTag");

  const memberSearchInput = document.getElementById("memberSearchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const searchResults = document.getElementById("searchResults");
  const selectedMemberCard = document.getElementById("selectedMemberCard");
  const smAvatar = document.getElementById("smAvatar");
  const smName = document.getElementById("smName");
  const smTag = document.getElementById("smTag");
  const smId = document.getElementById("smId");
  const smStatusChip = document.getElementById("smStatusChip");
  const smStatusText = document.getElementById("smStatusText");
  const unselectMemberBtn = document.getElementById("unselectMemberBtn");

  const durationChips = document.getElementById("durationChips");
  const customDurationCheck = document.getElementById("customDurationCheck");
  const customInputs = document.getElementById("customInputs");
  const customDurationValue = document.getElementById("customDurationValue");
  const customDurationUnit = document.getElementById("customDurationUnit");

  const reasonInput = document.getElementById("reasonInput");
  const presetPills = document.querySelectorAll(".preset-pill");

  const applyTimeoutBtn = document.getElementById("applyTimeoutBtn");
  const untimeoutBtn = document.getElementById("untimeoutBtn");
  const modActionSelect = document.getElementById("modActionSelect");
  const punishmentChannelSelect = document.getElementById("punishmentChannelSelect");
  const unbanIdWrapper = document.getElementById("unbanIdWrapper");
  const unbanUserIdInput = document.getElementById("unbanUserIdInput");
  const cfgMsgChannel = document.getElementById("cfgMsgChannel");
  const cfgMemberChannel = document.getElementById("cfgMemberChannel");
  const cfgVoiceChannel = document.getElementById("cfgVoiceChannel");
  const saveChannelConfigBtn = document.getElementById("saveChannelConfigBtn");
  const channelsCountBadge = document.getElementById("channelsCountBadge");
  const activeTimeoutsList = document.getElementById("activeTimeoutsList");
  const refreshTimeoutsBtn = document.getElementById("refreshTimeoutsBtn");

  const logsFeed = document.getElementById("logsFeed");
  const feedEmptyHint = document.getElementById("feedEmptyHint");
  const pauseFeedBtn = document.getElementById("pauseFeedBtn");
  const pauseFeedText = document.getElementById("pauseFeedText");
  const clearFeedBtn = document.getElementById("clearFeedBtn");
  const feedTabs = document.querySelectorAll(".feed-tab");

  const badgeAll = document.getElementById("badgeAll");
  const badgeMsg = document.getElementById("badgeMsg");
  const badgeMember = document.getElementById("badgeMember");
  const badgeVoice = document.getElementById("badgeVoice");
  const badgeMod = document.getElementById("badgeMod");

  const dmUsersList = document.getElementById("dmUsersList");
  const dmTargetIdInput = document.getElementById("dmTargetIdInput");

  const pageNav = document.getElementById("pageNav");
  const dashboardPage = document.getElementById("dashboardPage");
  const chatPage = document.getElementById("chatPage");
  const backToDashboardBtn = document.getElementById("backToDashboardBtn");
  const chatModeTabs = document.querySelectorAll(".chat-mode-tab");
  const chatDmSidebar = document.getElementById("chatDmSidebar");
  const chatChannelSidebar = document.getElementById("chatChannelSidebar");
  const chatChannelsList = document.getElementById("chatChannelsList");
  const chatMainTitle = document.getElementById("chatMainTitle");
  const chatMessagesArea = document.getElementById("chatMessagesArea");
  const chatComposeInput = document.getElementById("chatComposeInput");
  const chatSendBtn = document.getElementById("chatSendBtn");
  const refreshChatBtn = document.getElementById("refreshChatBtn");
  const replyPreviewBar = document.getElementById("replyPreviewBar");
  const replyPreviewText = document.getElementById("replyPreviewText");
  const cancelReplyBtn = document.getElementById("cancelReplyBtn");
  const chatFileInput = document.getElementById("chatFileInput");
  const attachFileBtn = document.getElementById("attachFileBtn");
  const attachmentPreviewBar = document.getElementById("attachmentPreviewBar");
  const attachmentPreviewImg = document.getElementById("attachmentPreviewImg");
  const attachmentPreviewName = document.getElementById("attachmentPreviewName");
  const cancelAttachmentBtn = document.getElementById("cancelAttachmentBtn");
  const toggleGifBtn = document.getElementById("toggleGifBtn");
  const gifPickerPopover = document.getElementById("gifPickerPopover");
  const gifSearchInput = document.getElementById("gifSearchInput");
  const closeGifPickerBtn = document.getElementById("closeGifPickerBtn");
  const gifGrid = document.getElementById("gifGrid");

  // ============================================================
  //  Init
  // ============================================================
  async function init() {
    try {
      const authRes = await fetch("/auth/me");
      const auth = await authRes.json();
      if (!auth.authenticated) {
        if (authOverlay) authOverlay.style.display = "flex";
        if (!auth.oauthConfigured && authSetupNote && authRedirectPreview) {
          authSetupNote.style.display = "block";
          authRedirectPreview.textContent = auth.redirectUri || `${location.origin}/auth/callback`;
        }
        return;
      }

      if (adminUserPill && auth.user) {
        adminUserPill.style.display = "flex";
        if (adminAvatar) adminAvatar.src = auth.user.avatar || "https://cdn.discordapp.com/embed/avatars/0.png";
        if (adminUsername) adminUsername.textContent = auth.user.username || auth.user.tag;
      }
    } catch (err) {
      console.error("Auth check failed:", err);
    }

    socket.connect();
    setupSocketListeners();
    setupEventListeners();
    await fetchBotStatus();
    await fetchLogs();
    await fetchDms();
    startCountdownTicker();
  }

  // ============================================================
  //  Fetch Bot Status
  // ============================================================
  async function fetchBotStatus() {
    try {
      const res = await fetch("/api/status");
      const data = await res.json();

      if (!data.online) {
        botStatusBadge.style.background = "rgba(239, 68, 68, 0.15)";
        botStatusBadge.style.color = "#f87171";
        botStatusBadge.style.borderColor = "rgba(239, 68, 68, 0.3)";
        botStatusText.textContent = "البوت غير متصل حالياً";
        pingValue.textContent = "-- ms";
        return;
      }

      botStatusText.textContent = "متصل وجاهز";
      pingValue.textContent = `${data.ping ?? 24} ms`;
      statBotTag.textContent = data.bot?.username ?? "الفلاح الصناعي";

      if (data.guilds && data.guilds.length > 0) {
        const guild = data.guilds[0];
        currentGuildId = guild.id;
        guildName.textContent = guild.name;
        statTotalMembers.textContent = guild.memberCount.toLocaleString();

        if (guild.icon) {
          guildIcon.src = guild.icon;
          guildIcon.style.display = "block";
        }

        // Fetch timed out members, all members, and all channels
        await Promise.all([
          fetchTimedOutMembers(),
          searchMembers(""),
          fetchGuildChannels(),
        ]);
      } else {
        guildName.textContent = "لم يتم الانضمام لأي سيرفر بعد";
      }
    } catch (err) {
      console.error("Failed to fetch bot status:", err);
      botStatusText.textContent = "فشل الاتصال بالخادم";
    }
  }

  // ============================================================
  //  Socket.io Realtime Events
  // ============================================================
  function setupSocketListeners() {
    socket.on("connect", () => {
      console.log("[SOCKET] Connected to dashboard server");
    });

    socket.on("disconnect", () => {
      console.log("[SOCKET] Disconnected from dashboard server");
      showToast("انقطع الاتصال اللحظي بالخادم", "error");
    });

    // Realtime log broadcast
    socket.on("new_log", (log) => {
      allLogs.unshift(log);
      if (allLogs.length > 300) allLogs.pop();
      updateBadges();

      if (!isFeedPaused) {
        renderSingleLog(log, true);
      }
    });

    // Timeout state changed in server
    socket.on("timeouts_updated", async () => {
      await fetchTimedOutMembers();
      // If currently selected member was updated
      if (selectedMember) {
        refreshSelectedMemberStatus();
      }
    });

    // Realtime DM received or sent
    socket.on("new_dm", ({ userId, convo }) => {
      const idx = dmConversations.findIndex((c) => c.userId === userId);
      if (idx >= 0) dmConversations[idx] = convo;
      else dmConversations.unshift(convo);
      dmConversations.sort((a, b) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0));
      if (!activeDmUserId) activeDmUserId = userId;
      renderDmUsers();
      if (chatMode === "dms" && activeDmUserId === userId) renderDmChat();
    });

    // Realtime server channel message
    socket.on("new_channel_message", (msg) => {
      if (chatMode === "channels" && activeChatChannelId === msg.channelId) {
        if (!activeChannelMessages.some((m) => m.id === msg.id)) {
          activeChannelMessages.push(msg);
          renderChannelChat();
        }
      }
    });
  }

  // ============================================================
  //  Event Listeners
  // ============================================================
  function setupEventListeners() {
    // Search member with debounce (empty query loads full member list)
    let searchTimeout = null;
    memberSearchInput.addEventListener("input", (e) => {
      const q = e.target.value.trim();
      clearSearchBtn.style.display = q ? "block" : "none";
      clearTimeout(searchTimeout);

      searchTimeout = setTimeout(() => {
        searchMembers(q);
      }, 250);
    });

    clearSearchBtn.addEventListener("click", () => {
      memberSearchInput.value = "";
      clearSearchBtn.style.display = "none";
      searchMembers("");
    });

    if (modActionSelect) {
      modActionSelect.addEventListener("change", () => {
        const isUnban = modActionSelect.value === "unban";
        if (unbanIdWrapper) unbanIdWrapper.style.display = isUnban ? "block" : "none";
      });
    }

    if (saveChannelConfigBtn) {
      saveChannelConfigBtn.addEventListener("click", saveGuildChannelConfig);
    }

    if (pageNav) {
      pageNav.querySelectorAll(".page-nav-btn").forEach((btn) => {
        btn.addEventListener("click", () => switchPage(btn.dataset.page));
      });
    }
    if (backToDashboardBtn) {
      backToDashboardBtn.addEventListener("click", () => switchPage("dashboard"));
    }

    chatModeTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        chatModeTabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        chatMode = tab.dataset.mode;
        if (chatDmSidebar) chatDmSidebar.style.display = chatMode === "dms" ? "block" : "none";
        if (chatChannelSidebar) chatChannelSidebar.style.display = chatMode === "channels" ? "block" : "none";
        if (chatMode === "dms") renderDmChat();
        else renderChannelChat();
      });
    });

    if (chatSendBtn) {
      chatSendBtn.addEventListener("click", handleChatSend);
    }
    if (chatComposeInput) {
      chatComposeInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") handleChatSend();
      });
    }
    if (refreshChatBtn) {
      refreshChatBtn.addEventListener("click", async () => {
        if (chatMode === "dms") await fetchDms();
        else if (activeChatChannelId) await selectServerChannel(activeChatChannelId);
      });
    }
    if (cancelReplyBtn) cancelReplyBtn.addEventListener("click", clearReplyTarget);
    if (cancelAttachmentBtn) cancelAttachmentBtn.addEventListener("click", clearAttachment);
    if (attachFileBtn && chatFileInput) {
      attachFileBtn.addEventListener("click", () => chatFileInput.click());
      chatFileInput.addEventListener("change", () => {
        if (chatFileInput.files?.[0]) readAttachmentFile(chatFileInput.files[0]);
      });
    }
    if (chatComposeInput) {
      chatComposeInput.addEventListener("paste", (e) => {
        const items = e.clipboardData?.items || [];
        for (const item of items) {
          if (item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) readAttachmentFile(file);
            break;
          }
        }
      });
    }
    if (toggleGifBtn && gifPickerPopover) {
      toggleGifBtn.addEventListener("click", () => {
        const open = gifPickerPopover.style.display === "none";
        gifPickerPopover.style.display = open ? "block" : "none";
        if (open) loadGifs(gifSearchInput?.value || "reaction");
      });
    }
    if (closeGifPickerBtn && gifPickerPopover) {
      closeGifPickerBtn.addEventListener("click", () => {
        gifPickerPopover.style.display = "none";
      });
    }
    if (gifSearchInput) {
      let gifTimer = null;
      gifSearchInput.addEventListener("input", () => {
        clearTimeout(gifTimer);
        gifTimer = setTimeout(() => loadGifs(gifSearchInput.value.trim() || "reaction"), 350);
      });
    }

    unselectMemberBtn.addEventListener("click", () => {
      clearSelectedMember();
    });

    // Duration Chips
    durationChips.querySelectorAll(".duration-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        durationChips.querySelectorAll(".duration-chip").forEach((c) => c.classList.remove("active"));
        btn.classList.add("active");
        selectedDurationMs = parseInt(btn.dataset.ms, 10);
        customDurationCheck.checked = false;
        customInputs.style.display = "none";
        isCustomDuration = false;
      });
    });

    // Custom Duration Toggle
    customDurationCheck.addEventListener("change", (e) => {
      isCustomDuration = e.target.checked;
      customInputs.style.display = isCustomDuration ? "flex" : "none";
      if (isCustomDuration) {
        durationChips.querySelectorAll(".duration-chip").forEach((c) => c.classList.remove("active"));
        calcCustomDuration();
      } else {
        const first = durationChips.querySelector(".duration-chip");
        first.classList.add("active");
        selectedDurationMs = parseInt(first.dataset.ms, 10);
      }
    });

    customDurationValue.addEventListener("input", calcCustomDuration);
    customDurationUnit.addEventListener("change", calcCustomDuration);

    function calcCustomDuration() {
      const val = Math.max(1, parseInt(customDurationValue.value || "1", 10));
      const unit = customDurationUnit.value;
      let multiplier = 60 * 1000;
      if (unit === "h") multiplier = 60 * 60 * 1000;
      if (unit === "d") multiplier = 24 * 60 * 60 * 1000;
      selectedDurationMs = val * multiplier;
    }

    // Reason Presets
    presetPills.forEach((pill) => {
      pill.addEventListener("click", () => {
        reasonInput.value = pill.dataset.reason;
        reasonInput.focus();
      });
    });

    // Apply Timeout Button
    applyTimeoutBtn.addEventListener("click", handleApplyTimeout);

    // Lift Timeout Button
    untimeoutBtn.addEventListener("click", handleLiftTimeout);

    // Refresh Timeouts
    refreshTimeoutsBtn.addEventListener("click", async () => {
      refreshTimeoutsBtn.classList.add("spinning");
      await fetchTimedOutMembers();
      setTimeout(() => refreshTimeoutsBtn.classList.remove("spinning"), 500);
      showToast("تم تحديث قائمة المعزولين", "success");
    });

    // Feed Tabs Filter
    feedTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        feedTabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        currentFilter = tab.dataset.filter;
        renderLogsFeed();
      });
    });

    // Pause Feed Button
    pauseFeedBtn.addEventListener("click", () => {
      isFeedPaused = !isFeedPaused;
      if (isFeedPaused) {
        pauseFeedBtn.classList.add("paused");
        pauseFeedText.textContent = "موقوف";
      } else {
        pauseFeedBtn.classList.remove("paused");
        pauseFeedText.textContent = "مباشر";
        renderLogsFeed();
      }
    });

    // Clear Feed Button
    clearFeedBtn.addEventListener("click", () => {
      allLogs = [];
      updateBadges();
      renderLogsFeed();
      showToast("تم مسح السجلات المعروضة", "info");
    });
  }

  // ============================================================
  //  Search Members
  // ============================================================
  async function searchMembers(query) {
    if (!currentGuildId) return;
    try {
      searchResults.style.display = "block";
      searchResults.innerHTML = `<div style="padding:12px;text-align:center;color:var(--text-muted);font-size:0.85rem;">جاري البحث...</div>`;

      const res = await fetch(`/api/guilds/${currentGuildId}/members?q=${encodeURIComponent(query)}`);
      const members = await res.json();

      if (!members || members.length === 0) {
        searchResults.innerHTML = `<div style="padding:12px;text-align:center;color:var(--text-muted);font-size:0.85rem;">لم يتم العثور على أي عضو بهذا الاسم.</div>`;
        return;
      }

      searchResults.innerHTML = "";
      members.forEach((m) => {
        const item = document.createElement("div");
        item.className = "member-result-item";
        item.innerHTML = `
          <div class="mri-left">
            <img class="mri-avatar" src="${m.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png'}" alt="Avatar" />
            <div class="mri-info">
              <span class="mri-name">${escapeHtml(m.displayName || m.username)}</span>
              <span class="mri-tag">${escapeHtml(m.tag)} • ${escapeHtml(m.highestRole || "")}</span>
            </div>
          </div>
          <div>
            ${m.isTimedOut ? '<span class="mri-badge timed-out">معزول حالياً</span>' : ''}
            ${m.isMuted ? '<span class="mri-badge timed-out">مكتوم رول</span>' : ''}
          </div>
        `;

        item.addEventListener("click", () => {
          selectMember(m);
        });

        searchResults.appendChild(item);
      });
    } catch (err) {
      console.error("Search error:", err);
      searchResults.innerHTML = `<div style="padding:12px;text-align:center;color:#f87171;font-size:0.85rem;">حدث خطأ أثناء البحث.</div>`;
    }
  }

  // ============================================================
  //  Select Member
  // ============================================================
  function selectMember(member) {
    selectedMember = member;
    selectedMemberCard.style.display = "flex";

    smAvatar.src = member.avatar || "https://cdn.discordapp.com/embed/avatars/0.png";
    smName.textContent = member.displayName || member.username;
    smTag.textContent = member.tag;
    smId.textContent = member.id;

    refreshSelectedMemberStatus();
  }

  function refreshSelectedMemberStatus() {
    if (!selectedMember) return;
    // Check if in active timeouts
    const active = activeTimeouts.find((t) => t.id === selectedMember.id);
    if (active || selectedMember.isTimedOut) {
      smStatusChip.className = "sm-status-chip warn";
      smStatusText.textContent = "عضو معزول حالياً (Timeout)";
      untimeoutBtn.style.display = "flex";
      applyTimeoutBtn.querySelector("span").textContent = "تحديث / تمديد الـ Timeout";
    } else {
      smStatusChip.className = "sm-status-chip";
      smStatusText.textContent = "عضو نشط (بدون عقوبة)";
      untimeoutBtn.style.display = "none";
      applyTimeoutBtn.querySelector("span").textContent = "تطبيق الـ Timeout الآن";
    }
  }

  function clearSelectedMember() {
    selectedMember = null;
    selectedMemberCard.style.display = "none";
    untimeoutBtn.style.display = "none";
    applyTimeoutBtn.querySelector("span").textContent = "تطبيق الـ Timeout الآن";
  }

  // ============================================================
  //  Fetch & Save Guild Channels
  // ============================================================
  async function fetchGuildChannels() {
    if (!currentGuildId) return;
    try {
      const res = await fetch(`/api/guilds/${currentGuildId}/channels`);
      const data = await res.json();
      const channels = data.channels || [];
      allGuildChannels = channels;
      const cfg = data.config || {};
      renderChatChannelsList();

      if (channelsCountBadge) channelsCountBadge.textContent = channels.length;

      const buildOptions = (list, selectedId, emptyLabel) => {
        let html = `<option value="">${emptyLabel}</option>`;
        for (const ch of list) {
          const cat = ch.parentName ? ` (${escapeHtml(ch.parentName)})` : "";
          const sel = ch.id === selectedId ? "selected" : "";
          html += `<option value="${ch.id}" ${sel}># ${escapeHtml(ch.name)}${cat}</option>`;
        }
        return html;
      };

      const PUNISHMENT_CATEGORY_ID = "1275076667378892804";
      const categoryChannels = channels.filter((ch) => ch.parentId === PUNISHMENT_CATEGORY_ID);
      const punishmentChannels = categoryChannels.length > 0 ? categoryChannels : channels;

      if (punishmentChannelSelect) {
        punishmentChannelSelect.innerHTML = buildOptions(punishmentChannels, "", "-- بدون إرسال تنبيه في الشات --");
      }
      if (cfgMsgChannel) cfgMsgChannel.innerHTML = buildOptions(channels, cfg.msgLogChannel, "-- غير محدد --");
      if (cfgMemberChannel) cfgMemberChannel.innerHTML = buildOptions(channels, cfg.memberLogChannel, "-- غير محدد --");
      if (cfgVoiceChannel) cfgVoiceChannel.innerHTML = buildOptions(channels, cfg.voiceLogChannel, "-- غير محدد --");
    } catch (err) {
      console.error("Failed to fetch guild channels:", err);
    }
  }

  async function saveGuildChannelConfig() {
    if (!currentGuildId) return;
    saveChannelConfigBtn.disabled = true;
    try {
      const res = await fetch(`/api/guilds/${currentGuildId}/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          msgLogChannel: cfgMsgChannel?.value || null,
          memberLogChannel: cfgMemberChannel?.value || null,
          voiceLogChannel: cfgVoiceChannel?.value || null,
        }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) throw new Error(result.error || "فشل حفظ الإعدادات");
      showToast("تم حفظ إعدادات القنوات بنجاح", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      saveChannelConfigBtn.disabled = false;
    }
  }

  // ============================================================
  //  Handle Apply Moderation Action
  // ============================================================
  async function handleApplyTimeout() {
    const action = modActionSelect ? modActionSelect.value : "timeout";
    const channelId = punishmentChannelSelect ? punishmentChannelSelect.value : "";
    const reason = reasonInput.value.trim() || "تم تطبيق الإجراء من لوحة التحكم (Dashboard)";
    const durationMs = selectedDurationMs;

    const targetId = action === "unban"
      ? (unbanUserIdInput?.value || "").trim()
      : selectedMember?.id;

    if (!targetId) {
      showToast(action === "unban" ? "أدخل User ID لفك الحظر" : "برجاء اختيار العضو المستهدف أولاً", "warn");
      return;
    }

    applyTimeoutBtn.disabled = true;
    applyTimeoutBtn.style.opacity = "0.7";

    try {
      const res = await fetch("/api/moderation/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guildId: currentGuildId,
          memberId: targetId,
          action,
          durationMs,
          reason,
          channelId: channelId || null,
        }),
      });

      const result = await res.json();
      if (!res.ok || !result.success) {
        throw new Error(result.error || "فشل تنفيذ الإجراء");
      }

      showToast(`تم تنفيذ (${action}) بنجاح`, "success");
      await Promise.all([fetchTimedOutMembers(), searchMembers(memberSearchInput.value.trim())]);
    } catch (err) {
      console.error(err);
      showToast(err.message, "error");
    } finally {
      applyTimeoutBtn.disabled = false;
      applyTimeoutBtn.style.opacity = "1";
    }
  }

  // ============================================================
  //  Handle Lift Timeout
  // ============================================================
  async function handleLiftTimeout() {
    if (!selectedMember) return;
    const reason = reasonInput.value.trim() || "تم فك العقوبة من لوحة التحكم (Dashboard)";

    untimeoutBtn.disabled = true;
    try {
      const res = await fetch("/api/moderation/untimeout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guildId: currentGuildId,
          memberId: selectedMember.id,
          reason,
        }),
      });

      const result = await res.json();
      if (!res.ok || !result.success) {
        throw new Error(result.error || "فشل فك الـ Timeout");
      }

      showToast(`تم فك الـ Timeout عن ${selectedMember.displayName || selectedMember.username}`, "success");
      selectedMember.isTimedOut = false;
      refreshSelectedMemberStatus();
      await fetchTimedOutMembers();
    } catch (err) {
      console.error(err);
      showToast(err.message, "error");
    } finally {
      untimeoutBtn.disabled = false;
    }
  }

  // ============================================================
  //  Fetch Timed Out Members
  // ============================================================
  async function fetchTimedOutMembers() {
    if (!currentGuildId) return;
    try {
      const res = await fetch(`/api/guilds/${currentGuildId}/timedout`);
      activeTimeouts = await res.json();

      statTimedOut.textContent = activeTimeouts.length;
      renderActiveTimeouts();
    } catch (err) {
      console.error("Failed to fetch timed out members:", err);
    }
  }

  function renderActiveTimeouts() {
    if (!activeTimeouts || activeTimeouts.length === 0) {
      activeTimeoutsList.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <circle cx="12" cy="12" r="10"/>
            <path d="M9 12l2 2 4-4"/>
          </svg>
          <p>لا يوجد أي عضو معزول حالياً بالسيرفر.</p>
        </div>
      `;
      return;
    }

    activeTimeoutsList.innerHTML = "";
    activeTimeouts.forEach((m) => {
      const item = document.createElement("div");
      item.className = "at-item";
      item.dataset.id = m.id;
      item.dataset.until = m.communicationDisabledUntilTimestamp;

      item.innerHTML = `
        <div class="at-user">
          <img class="at-avatar" src="${m.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png'}" alt="Avatar" />
          <div class="at-meta">
            <span class="at-username">${escapeHtml(m.displayName || m.username)}</span>
            <span class="at-reason">${escapeHtml(m.timeoutReason || 'بدون سبب مسجل')}</span>
          </div>
        </div>
        <div class="at-actions">
          <span class="at-countdown" id="cd-${m.id}">--:--</span>
          <button type="button" class="at-lift-btn" data-id="${m.id}" data-name="${escapeHtml(m.username)}">فك الميوت</button>
        </div>
      `;

      item.querySelector(".at-lift-btn").addEventListener("click", async (e) => {
        e.stopPropagation();
        const id = e.target.dataset.id;
        const name = e.target.dataset.name;
        await liftTimeoutDirect(id, name);
      });

      // Clicking on card selects them
      item.addEventListener("click", () => {
        selectMember(m);
      });

      activeTimeoutsList.appendChild(item);
    });

    updateCountdowns();
  }

  async function liftTimeoutDirect(memberId, name) {
    try {
      const res = await fetch("/api/moderation/untimeout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guildId: currentGuildId,
          memberId,
          reason: "تم إلغاء الميوت من لوحة التحكم",
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(`تم فك الميوت عن ${name}`, "success");
        await fetchTimedOutMembers();
        if (selectedMember && selectedMember.id === memberId) {
          selectedMember.isTimedOut = false;
          refreshSelectedMemberStatus();
        }
      } else {
        throw new Error(data.error);
      }
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function startCountdownTicker() {
    if (countdownInterval) clearInterval(countdownInterval);
    countdownInterval = setInterval(() => {
      updateCountdowns();
    }, 1000);
  }

  function updateCountdowns() {
    const now = Date.now();
    activeTimeouts.forEach((m) => {
      const cdEl = document.getElementById(`cd-${m.id}`);
      if (!cdEl) return;

      const diff = m.communicationDisabledUntilTimestamp - now;
      if (diff <= 0) {
        cdEl.textContent = "انتهى";
        cdEl.style.color = "#94a3b8";
      } else {
        cdEl.textContent = formatTimeDiff(diff);
      }
    });
  }

  function formatTimeDiff(ms) {
    const totalSec = Math.floor(ms / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;

    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${pad(mins)}:${pad(secs)}`;
  }

  function pad(n) {
    return n < 10 ? "0" + n : n;
  }

  // ============================================================
  //  Fetch Past Logs & Render
  // ============================================================
  async function fetchLogs() {
    try {
      const res = await fetch("/api/logs");
      allLogs = await res.json();
      updateBadges();
      renderLogsFeed();
    } catch (err) {
      console.error("Failed to fetch logs:", err);
    }
  }

  function updateBadges() {
    badgeAll.textContent = allLogs.length;
    badgeMsg.textContent = allLogs.filter((l) => l.type === "MSG").length;
    badgeMember.textContent = allLogs.filter((l) => l.type === "MEMBER").length;
    badgeVoice.textContent = allLogs.filter((l) => l.type === "VOICE").length;
    badgeMod.textContent = allLogs.filter((l) => l.type === "MOD").length;
  }

  function renderLogsFeed() {
    const filtered = currentFilter === "all"
      ? allLogs
      : allLogs.filter((l) => l.type === currentFilter);

    if (filtered.length === 0) {
      feedEmptyHint.style.display = "flex";
      logsFeed.innerHTML = "";
      logsFeed.appendChild(feedEmptyHint);
      return;
    }

    feedEmptyHint.style.display = "none";
    logsFeed.innerHTML = "";
    filtered.forEach((log) => renderSingleLog(log, false));
  }

  function renderSingleLog(log, prepend = false) {
    if (currentFilter !== "all" && log.type !== currentFilter) return;

    if (feedEmptyHint.parentNode === logsFeed) {
      feedEmptyHint.style.display = "none";
    }

    const item = document.createElement("div");
    item.className = `log-item ${getBorderClass(log)}`;

    let innerContent = "";

    if (log.action === "MESSAGE_DELETE") {
      innerContent = `
        <div class="log-header">
          <span class="log-type-tag"><span class="icon">🗑️</span> رسالة محذوفة</span>
          <span class="log-time">${formatTimeAgo(log.timestamp)}</span>
        </div>
        <div class="log-body">
          <div class="log-diff-box"><div class="log-diff-old">${escapeHtml(log.content || '[رسالة فارغة]')}</div></div>
        </div>
        <div class="log-meta-row">
          <span class="log-meta-item">الكاتب: <strong>${escapeHtml(log.author)}</strong></span>
          <span class="log-meta-item">القناة: <strong>${escapeHtml(log.channelName || log.channelId)}</strong></span>
        </div>
      `;
    } else if (log.action === "MESSAGE_UPDATE") {
      innerContent = `
        <div class="log-header">
          <span class="log-type-tag"><span class="icon">✏️</span> رسالة معدلة</span>
          <span class="log-time">${formatTimeAgo(log.timestamp)}</span>
        </div>
        <div class="log-body">
          <div class="log-diff-box">
            <div class="log-diff-old">قبل: ${escapeHtml(log.oldContent || '[غير متوفر]')}</div>
            <div class="log-diff-new">بعد: ${escapeHtml(log.newContent || '[غير متوفر]')}</div>
          </div>
        </div>
        <div class="log-meta-row">
          <span class="log-meta-item">الكاتب: <strong>${escapeHtml(log.author)}</strong></span>
          <span class="log-meta-item">القناة: <strong>${escapeHtml(log.channelName || log.channelId)}</strong></span>
        </div>
      `;
    } else if (log.action === "MEMBER_JOIN") {
      innerContent = `
        <div class="log-header">
          <span class="log-type-tag"><span class="icon">🚪📥</span> انضمام عضو جديد</span>
          <span class="log-time">${formatTimeAgo(log.timestamp)}</span>
        </div>
        <div class="log-meta-row">
          <span class="log-meta-item">العضو: <strong>${escapeHtml(log.user)}</strong></span>
          <span class="log-meta-item">عمر الحساب: <strong>${log.accountAge} يوم</strong></span>
          <span class="log-meta-item">إجمالي الأعضاء: <strong>${log.memberCount}</strong></span>
        </div>
      `;
    } else if (log.action === "MEMBER_LEAVE") {
      innerContent = `
        <div class="log-header">
          <span class="log-type-tag"><span class="icon">🚪📤</span> مغادرة عضو</span>
          <span class="log-time">${formatTimeAgo(log.timestamp)}</span>
        </div>
        <div class="log-meta-row">
          <span class="log-meta-item">العضو: <strong>${escapeHtml(log.user)}</strong></span>
          <span class="log-meta-item">الأدوار: <strong>${escapeHtml(log.roles || 'بدون أدوار')}</strong></span>
        </div>
      `;
    } else if (log.action === "VOICE_JOIN" || log.action === "VOICE_LEAVE" || log.action === "VOICE_MOVE") {
      const voiceIcon = log.action === "VOICE_JOIN" ? "🎙️🟢 دخل الروم الصوتي" : log.action === "VOICE_LEAVE" ? "🎙️🔴 غادر الروم الصوتي" : "🎙️🔄 انتقل بين الرومات";
      innerContent = `
        <div class="log-header">
          <span class="log-type-tag"><span class="icon">${voiceIcon}</span></span>
          <span class="log-time">${formatTimeAgo(log.timestamp)}</span>
        </div>
        <div class="log-meta-row">
          <span class="log-meta-item">العضو: <strong>${escapeHtml(log.user)}</strong></span>
          ${log.channel || log.channelName ? `<span class="log-meta-item">الروم: <strong>${escapeHtml(log.channel || log.channelName)}</strong></span>` : ''}
          ${log.fromChannel || log.oldChannel ? `<span class="log-meta-item">من: <strong>${escapeHtml(log.fromChannel || log.oldChannel)}</strong></span>` : ''}
          ${log.toChannel || log.newChannel ? `<span class="log-meta-item">إلى: <strong>${escapeHtml(log.toChannel || log.newChannel)}</strong></span>` : ''}
        </div>
      `;
    } else if (log.type === "MOD" || log.action === "TIMEOUT_APPLIED" || log.action === "TIMEOUT_REMOVED") {
      const modTitles = {
        TIMEOUT: "⚡ تطبيق Timeout",
        TIMEOUT_APPLIED: "⚡ تطبيق Timeout",
        MUTE: "🔇 تطبيق كتم رول (Mute)",
        TEMPBAN: "🔨 حظر مؤقت (Tempban)",
        KICK: "👢 طرد من السيرفر (Kick)",
        UNTIMEOUT: "✨ فك الـ Timeout",
        TIMEOUT_REMOVED: "🔓 فك الـ Timeout",
        UNMUTE: "🔊 فك الكتم (Unmute)",
        UNBAN: "🔓 فك الحظر (Unban)",
      };
      const title = modTitles[log.action] || `⚖️ إجراء إداري (${escapeHtml(log.action || "MOD")})`;
      innerContent = `
        <div class="log-header">
          <span class="log-type-tag">${title}</span>
          <span class="log-time">${formatTimeAgo(log.timestamp)}</span>
        </div>
        <div class="log-body">
          السبب: <strong>${escapeHtml(log.reason || 'بدون سبب')}</strong>
        </div>
        <div class="log-meta-row">
          <span class="log-meta-item">العضو: <strong>${escapeHtml(log.user || '--')}</strong></span>
          ${log.duration ? `<span class="log-meta-item">المدة: <strong>${escapeHtml(log.duration)}</strong></span>` : ''}
          <span class="log-meta-item">بواسطة: <strong>${escapeHtml(log.moderator || 'Dashboard')}</strong></span>
        </div>
      `;
    } else {
      innerContent = `
        <div class="log-header">
          <span class="log-type-tag">📌 ${escapeHtml(log.action || log.type || "حدث")}</span>
          <span class="log-time">${formatTimeAgo(log.timestamp)}</span>
        </div>
        <div class="log-meta-row">
          ${log.user ? `<span class="log-meta-item">المستخدم: <strong>${escapeHtml(log.user)}</strong></span>` : ''}
          ${log.reason ? `<span class="log-meta-item">التفاصيل: <strong>${escapeHtml(log.reason)}</strong></span>` : ''}
        </div>
      `;
    }

    item.innerHTML = innerContent;

    if (prepend && logsFeed.firstChild) {
      logsFeed.insertBefore(item, logsFeed.firstChild);
    } else {
      logsFeed.appendChild(item);
    }
  }

  function getBorderClass(log) {
    if (log.action === "MESSAGE_DELETE" || log.action === "MEMBER_LEAVE" || log.action === "VOICE_LEAVE" || log.action === "KICK" || log.action === "TEMPBAN") return "border-red";
    if (log.action === "MESSAGE_UPDATE" || log.action === "TIMEOUT_APPLIED" || log.action === "TIMEOUT" || log.action === "MUTE") return "border-yellow";
    if (log.action === "VOICE_MOVE") return "border-blue";
    return "border-green";
  }

  // ============================================================
  //  Page Navigation & Full-Page Chat (DMs + Server Channels)
  // ============================================================
  function switchPage(page) {
    if (pageNav) {
      pageNav.querySelectorAll(".page-nav-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.page === page);
      });
    }
    if (dashboardPage) dashboardPage.style.display = page === "dashboard" ? "block" : "none";
    if (chatPage) chatPage.style.display = page === "chat" ? "block" : "none";
  }

  function renderChatChannelsList() {
    if (!chatChannelsList) return;
    if (!allGuildChannels.length) {
      chatChannelsList.innerHTML = `<div class="dm-empty">لا توجد قنوات متاحة</div>`;
      return;
    }
    chatChannelsList.innerHTML = "";
    allGuildChannels.forEach((ch) => {
      const item = document.createElement("div");
      item.className = `dm-user-item ${ch.id === activeChatChannelId ? "active" : ""}`;
      item.innerHTML = `
        <div class="dm-user-meta">
          <span class="dm-user-name"># ${escapeHtml(ch.name)}</span>
          <span class="dm-user-preview">${escapeHtml(ch.parentName || "قناة نصية")}</span>
        </div>
      `;
      item.addEventListener("click", () => selectServerChannel(ch.id));
      chatChannelsList.appendChild(item);
    });
  }

  async function selectServerChannel(channelId) {
    if (!currentGuildId) return;
    activeChatChannelId = channelId;
    renderChatChannelsList();
    if (chatMessagesArea) chatMessagesArea.innerHTML = `<div class="dm-empty">جاري تحميل الرسائل...</div>`;
    try {
      const res = await fetch(`/api/guilds/${currentGuildId}/channels/${channelId}/messages`);
      activeChannelMessages = await res.json();
      renderChannelChat();
    } catch (err) {
      if (chatMessagesArea) chatMessagesArea.innerHTML = `<div class="dm-empty">تعذر تحميل الرسائل</div>`;
    }
  }

  function renderMessageMediaHtml(content, attachments) {
    let html = "";
    const text = (content || "").trim();
    const isGifUrl = /^https?:\/\/\S+\.(gif|png|jpg|jpeg|webp)(\?\S*)?$/i.test(text) || /^https?:\/\/(media\.)?tenor\.com\/\S+$/i.test(text);
    if (isGifUrl) {
      html += `<img src="${escapeHtml(text)}" class="chat-inline-img" alt="GIF" />`;
    } else if (text) {
      html += `<div>${escapeHtml(text)}</div>`;
    }
    if (Array.isArray(attachments)) {
      for (const att of attachments) {
        if (att.contentType?.startsWith("image/") || /\.(gif|png|jpg|jpeg|webp)(\?|$)/i.test(att.url || att.name || "")) {
          html += `<img src="${escapeHtml(att.url)}" class="chat-inline-img" alt="${escapeHtml(att.name || "image")}" />`;
        } else if (att.url) {
          html += `<div><a href="${escapeHtml(att.url)}" target="_blank" style="color:#34d399;">📎 ${escapeHtml(att.name || "ملف")}</a></div>`;
        }
      }
    }
    return html || `<div>[رسالة]</div>`;
  }

  function setReplyTarget(msg) {
    replyingTo = { id: msg.id, author: msg.author, content: msg.content || "[مرفق]" };
    if (replyPreviewBar && replyPreviewText) {
      replyPreviewText.textContent = `↩️ جاري الرد على ${msg.author}: ${(msg.content || "[مرفق]").slice(0, 60)}`;
      replyPreviewBar.style.display = "flex";
    }
    chatComposeInput?.focus();
  }

  function clearReplyTarget() {
    replyingTo = null;
    if (replyPreviewBar) replyPreviewBar.style.display = "none";
  }

  function readAttachmentFile(file) {
    if (file.size > 10 * 1024 * 1024) {
      showToast("حجم الملف أكبر من 10 ميجا", "warn");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      pendingAttachment = { name: file.name || "upload.png", dataBase64: reader.result };
      if (attachmentPreviewBar && attachmentPreviewName) {
        attachmentPreviewName.textContent = pendingAttachment.name;
        if (attachmentPreviewImg && file.type.startsWith("image/")) {
          attachmentPreviewImg.src = reader.result;
          attachmentPreviewImg.style.display = "block";
        } else if (attachmentPreviewImg) {
          attachmentPreviewImg.style.display = "none";
        }
        attachmentPreviewBar.style.display = "flex";
      }
    };
    reader.readAsDataURL(file);
  }

  function clearAttachment() {
    pendingAttachment = null;
    if (chatFileInput) chatFileInput.value = "";
    if (attachmentPreviewBar) attachmentPreviewBar.style.display = "none";
  }

  async function loadGifs(query) {
    if (!gifGrid) return;
    gifGrid.innerHTML = `<div class="dm-empty">جاري البحث...</div>`;
    try {
      const res = await fetch(`/api/gifs?q=${encodeURIComponent(query)}`);
      const gifs = await res.json();
      gifGrid.innerHTML = "";
      gifs.forEach((g) => {
        const img = document.createElement("img");
        img.src = g.preview || g.url;
        img.alt = g.title || "GIF";
        img.addEventListener("click", async () => {
          if (gifPickerPopover) gifPickerPopover.style.display = "none";
          await sendChatPayload(g.url, null);
        });
        gifGrid.appendChild(img);
      });
    } catch (_) {
      gifGrid.innerHTML = `<div class="dm-empty">تعذر تحميل الـ GIFs</div>`;
    }
  }

  function renderChannelChat() {
    if (!chatMessagesArea || !chatMainTitle) return;
    const ch = allGuildChannels.find((c) => c.id === activeChatChannelId);
    if (!ch) {
      chatMainTitle.textContent = "اختر قناة من السيرفر لعرض الشات والإرسال فيها";
      chatMessagesArea.innerHTML = `<div class="dm-empty">اختر قناة من القائمة الجانبية</div>`;
      return;
    }
    chatMainTitle.textContent = `# ${ch.name} — إرسال رسالة في السيرفر`;
    chatMessagesArea.innerHTML = "";
    if (!activeChannelMessages.length) {
      chatMessagesArea.innerHTML = `<div class="dm-empty">لا توجد رسائل حديثة في هذه القناة</div>`;
      return;
    }
    activeChannelMessages.forEach((m) => {
      const div = document.createElement("div");
      div.className = `dm-msg ${m.isBot ? "out" : "in"}`;
      const replyHtml = m.replyTo
        ? `<div class="chat-reply-quote">↩️ <strong>${escapeHtml(m.replyTo.author)}</strong>: ${escapeHtml(m.replyTo.content || "")}</div>`
        : "";
      div.innerHTML = `
        ${replyHtml}
        <div class="chat-msg-top">
          <span class="chat-msg-author">${escapeHtml(m.author)}</span>
          <button type="button" class="chat-reply-btn">↩️ رد</button>
        </div>
        ${renderMessageMediaHtml(m.content, m.attachments)}
        <span class="dm-msg-time">${formatTimeAgo(m.timestamp)}</span>
      `;
      div.querySelector(".chat-reply-btn").addEventListener("click", () => setReplyTarget(m));
      chatMessagesArea.appendChild(div);
    });
    chatMessagesArea.scrollTop = chatMessagesArea.scrollHeight;
  }

  async function fetchDms() {
    try {
      const res = await fetch("/api/dms");
      dmConversations = await res.json();
      if (!activeDmUserId && dmConversations.length > 0) {
        activeDmUserId = dmConversations[0].userId;
      }
      renderDmUsers();
      if (chatMode === "dms") renderDmChat();
    } catch (err) {
      console.error("Failed to fetch DMs:", err);
    }
  }

  function renderDmUsers() {
    if (!dmUsersList) return;
    if (!dmConversations.length) {
      dmUsersList.innerHTML = `<div class="dm-empty">لا توجد رسائل خاصة بعد</div>`;
      return;
    }
    dmUsersList.innerHTML = "";
    dmConversations.forEach((c) => {
      const lastMsg = c.messages?.[c.messages.length - 1]?.content || "";
      const item = document.createElement("div");
      item.className = `dm-user-item ${c.userId === activeDmUserId ? "active" : ""}`;
      item.innerHTML = `
        <img src="${c.avatar || "https://cdn.discordapp.com/embed/avatars/0.png"}" alt="Avatar" />
        <div class="dm-user-meta">
          <span class="dm-user-name">${escapeHtml(c.username || c.userId)}</span>
          <span class="dm-user-preview">${escapeHtml(lastMsg)}</span>
        </div>
      `;
      item.addEventListener("click", () => {
        activeDmUserId = c.userId;
        if (dmTargetIdInput) dmTargetIdInput.value = c.userId;
        renderDmUsers();
        renderDmChat();
      });
      dmUsersList.appendChild(item);
    });
  }

  function renderDmChat() {
    if (!chatMessagesArea || !chatMainTitle) return;
    const convo = dmConversations.find((c) => c.userId === activeDmUserId);
    if (!convo) {
      chatMainTitle.textContent = "اختر محادثة خاصة أو اكتب User ID للمراسلة";
      chatMessagesArea.innerHTML = `<div class="dm-empty">لا توجد رسائل في هذه المحادثة</div>`;
      return;
    }
    if (dmTargetIdInput && !dmTargetIdInput.value) dmTargetIdInput.value = convo.userId;
    chatMainTitle.textContent = `💬 خاص مع: ${convo.tag || convo.username} (${convo.userId})`;
    chatMessagesArea.innerHTML = "";
    (convo.messages || []).forEach((m) => {
      const div = document.createElement("div");
      div.className = `dm-msg ${m.direction === "out" ? "out" : "in"}`;
      div.innerHTML = `
        <div>${escapeHtml(m.content)}</div>
        <span class="dm-msg-time">${formatTimeAgo(m.timestamp)}</span>
      `;
      chatMessagesArea.appendChild(div);
    });
    chatMessagesArea.scrollTop = chatMessagesArea.scrollHeight;
  }

  async function handleChatSend() {
    const content = (chatComposeInput?.value || "").trim();
    if (!content && !pendingAttachment) {
      showToast("اكتب رسالة أو أرفق صورة أولاً", "warn");
      return;
    }
    await sendChatPayload(content, pendingAttachment);
  }

  async function sendChatPayload(content, attachment) {
    chatSendBtn.disabled = true;
    try {
      if (chatMode === "channels") {
        if (!activeChatChannelId) throw new Error("اختر قناة من السيرفر أولاً");
        const res = await fetch(`/api/guilds/${currentGuildId}/channels/${activeChatChannelId}/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content,
            replyToMessageId: replyingTo?.id || null,
            attachment: attachment || null,
          }),
        });
        const result = await res.json();
        if (!res.ok || !result.success) throw new Error(result.error || "فشل الإرسال في القناة");
        chatComposeInput.value = "";
        clearReplyTarget();
        clearAttachment();
        showToast("تم الإرسال في القناة", "success");
      } else {
        const userId = (dmTargetIdInput?.value || activeDmUserId || "").trim();
        if (!userId) throw new Error("اختر مستخدماً أو أدخل User ID");
        const res = await fetch("/api/dms/reply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId,
            content,
            attachment: attachment || null,
          }),
        });
        const result = await res.json();
        if (!res.ok || !result.success) throw new Error(result.error || "فشل الإرسال في الخاص");
        chatComposeInput.value = "";
        clearAttachment();
        activeDmUserId = userId;
        showToast("تم إرسال الرسالة في الخاص", "success");
        await fetchDms();
      }
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      chatSendBtn.disabled = false;
    }
  }

  function formatTimeAgo(ts) {
    const s = Math.floor((Date.now() - ts) / 1000);
    if (s < 10) return "الآن";
    if (s < 60) return `منذ ${s} ثانية`;
    const m = Math.floor(s / 60);
    if (m < 60) return `منذ ${m} دقيقة`;
    const h = Math.floor(m / 60);
    if (h < 24) return `منذ ${h} ساعة`;
    return new Date(ts).toLocaleTimeString("ar-EG");
  }

  // ============================================================
  //  Toast Utility
  // ============================================================
  function showToast(message, type = "success") {
    const container = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;

    const icon = type === "success" ? "✓" : type === "error" ? "✕" : "⚠️";
    toast.innerHTML = `<span>${icon}</span> <span>${escapeHtml(message)}</span>`;

    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(10px)";
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  function escapeHtml(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  // Start app
  window.addEventListener("DOMContentLoaded", init);
})();
