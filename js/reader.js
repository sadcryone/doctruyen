(function () {
  const STORAGE_KEY = "personal_ln_reader_v2";

  const DEFAULT_STATE = {
    theme: "sepia",
    fontSize: 18,
    spacing: "relaxed",
    font: "serif",
    width: "medium",
    dialogueHighlight: true,
    indentParas: false,
    ttsRate: 1,
    ttsVoice: "",
    ttsAutoNext: true,
    currentBookId: "86-vol12",
    bookProgress: {}, // { [bookId]: { chapterIndex: 0, scrollY: 0 } }
    bookmarks: []     // [{ bookId, chapterIndex, chapterTitle, paraIndex, preview, createdAt }]
  };

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_STATE,
        ...parsed,
        bookProgress: parsed.bookProgress || {},
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : []
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }

  // DOM Elements
  const progressBar = document.getElementById("progressBar");
  const bookTitleBtn = document.getElementById("bookTitleBtn");
  const chapterSelect = document.getElementById("chapterSelect");
  const prevTopBtn = document.getElementById("prevTopBtn");
  const nextTopBtn = document.getElementById("nextTopBtn");
  const prevBottomBtn = document.getElementById("prevBottomBtn");
  const nextBottomBtn = document.getElementById("nextBottomBtn");
  const scrollTopBtn = document.getElementById("scrollTopBtn");
  const settingsToggleBtn = document.getElementById("settingsToggleBtn");
  const settingsPanel = document.getElementById("settingsPanel");
  const fontSizeDisplay = document.getElementById("fontSizeDisplay");

  const drawer = document.getElementById("tocDrawer");
  const drawerBackdrop = document.getElementById("drawerBackdrop");
  const drawerBookTitle = document.getElementById("drawerBookTitle");
  const tocList = document.getElementById("tocList");
  const galleryList = document.getElementById("galleryList");
  const bookmarkList = document.getElementById("bookmarkList");

  const chapterBadge = document.getElementById("chapterBadge");
  const chapterTitle = document.getElementById("chapterTitle");
  const chapterMeta = document.getElementById("chapterMeta");
  const epigraphBox = document.getElementById("epigraphBox");
  const chapterBody = document.getElementById("chapterBody");
  const footerNote = document.getElementById("footerNote");
  const bookmarkChapterBtn = document.getElementById("bookmarkChapterBtn");

  // Modals
  const libraryModal = document.getElementById("libraryModal");
  const bookGrid = document.getElementById("bookGrid");
  const glossaryModal = document.getElementById("glossaryModal");
  const glossaryBody = document.getElementById("glossaryBody");
  const searchModal = document.getElementById("searchModal");
  const searchInput = document.getElementById("searchInput");
  const searchResults = document.getElementById("searchResults");

  // Lightbox
  const lightbox = document.getElementById("lightbox");
  const lightboxImg = document.getElementById("lightboxImg");
  const lightboxCaption = document.getElementById("lightboxCaption");
  const lightboxToggleLangBtn = document.getElementById("lightboxToggleLangBtn");
  const lightboxPrevBtn = document.getElementById("lightboxPrevBtn");
  const lightboxNextBtn = document.getElementById("lightboxNextBtn");
  const lightboxCloseBtn = document.getElementById("lightboxCloseBtn");

  let currentLightboxItems = [];
  let currentLightboxIndex = 0;
  let currentLightboxShowOriginal = false;
  let toastTimer = null;

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2200);
  }

  function getActiveBook() {
    const book = window.NOVEL_LIBRARY.getBook(state.currentBookId);
    if (book) state.currentBookId = book.id;
    return book;
  }

  function getBookProgress(bookId) {
    if (!state.bookProgress[bookId]) {
      state.bookProgress[bookId] = { chapterIndex: 0, scrollY: 0 };
    }
    return state.bookProgress[bookId];
  }

  // Safely append text with lightweight *italic* inline spans
  function appendFormattedText(parent, text) {
    const parts = String(text || "").split(/(\*[^*]+\*)/g);
    parts.forEach((part) => {
      if (part.length >= 2 && part.startsWith("*") && part.endsWith("*")) {
        const em = document.createElement("em");
        em.textContent = part.slice(1, -1);
        parent.appendChild(em);
      } else if (part) {
        parent.appendChild(document.createTextNode(part));
      }
    });
  }

  function collectBookImages(book) {
    const imgs = [];
    const seen = new Set();
    [book.visualRefs, book.gallery].forEach((list) => {
      if (Array.isArray(list)) {
        list.forEach((g) => {
          if (g && g.src && !seen.has(g.src)) {
            seen.add(g.src);
            imgs.push(g);
          }
        });
      }
    });
    (book.chapters || []).forEach((ch, chIdx) => {
      (ch.content || []).forEach((item) => {
        if (item.type === "image" && item.src && !seen.has(item.src)) {
          seen.add(item.src);
          imgs.push({
            src: item.src,
            srcOriginal: item.srcOriginal || "",
            srcTranslated: item.srcTranslated || "",
            caption: item.caption || ch.title,
            alt: item.alt || ch.title,
            chapterIndex: chIdx
          });
        }
      });
    });
    return imgs;
  }

  function estimateReadingTime(content) {
    const words = (content || []).reduce((acc, item) => {
      if (!item.text) return acc;
      return acc + item.text.trim().split(/\s+/).length;
    }, 0);
    return Math.max(1, Math.round(words / 220));
  }

  function renderBlock(item, idx, book, chIdx) {
    if (item.type === "scene-break") {
      const div = document.createElement("div");
      div.className = "scene-break";
      div.textContent = item.text || "†";
      return div;
    }

    if (item.type === "image") {
      const figure = document.createElement("figure");
      figure.className = "story-figure";

      const toolbar = document.createElement("div");
      toolbar.className = "story-figure-toolbar";
      const altSrc = item.srcTranslated || item.srcOriginal || "";
      const isDefaultOriginal = !!item.srcTranslated;
      const label = document.createElement("span");
      label.textContent = altSrc ? "Minh họa & Tài liệu (Có bản dịch chữ)" : "Minh họa";
      toolbar.appendChild(label);

      const actions = document.createElement("div");
      actions.className = "fig-actions";

      let showingAlt = false;
      const img = document.createElement("img");
      img.src = item.src;
      img.alt = item.alt || item.caption || "Minh họa";
      img.loading = "lazy";

      if (altSrc) {
        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "fig-btn";
        toggleBtn.textContent = isDefaultOriginal ? "Xem bản Việt hóa" : "Xem bản gốc (EN)";
        toggleBtn.addEventListener("click", () => {
          showingAlt = !showingAlt;
          img.src = showingAlt ? altSrc : item.src;
          toggleBtn.textContent = showingAlt
            ? (isDefaultOriginal ? "Xem bản gốc (EN)" : "Xem bản Việt hóa")
            : (isDefaultOriginal ? "Xem bản Việt hóa" : "Xem bản gốc (EN)");
          toggleBtn.classList.toggle("active", showingAlt);
        });
        actions.appendChild(toggleBtn);
      }

      const zoomBtn = document.createElement("button");
      zoomBtn.type = "button";
      zoomBtn.className = "fig-btn";
      zoomBtn.textContent = "Phóng to";
      const openThisLightbox = () => openLightboxBySrc(item.src, showingAlt);
      zoomBtn.addEventListener("click", openThisLightbox);
      img.addEventListener("click", openThisLightbox);
      actions.appendChild(zoomBtn);

      toolbar.appendChild(actions);
      figure.appendChild(toolbar);
      figure.appendChild(img);

      if (item.caption || item.note) {
        const cap = document.createElement("figcaption");
        if (item.caption) {
          const titleDiv = document.createElement("div");
          titleDiv.className = "fig-caption-title";
          titleDiv.textContent = item.caption;
          cap.appendChild(titleDiv);
        }
        if (item.note) {
          const noteDiv = document.createElement("div");
          noteDiv.className = "fig-caption-note";
          noteDiv.textContent = item.note;
          cap.appendChild(noteDiv);
        }
        figure.appendChild(cap);
      }
      return figure;
    }

    const p = document.createElement("p");
    p.dataset.paraIndex = String(idx);
    if (item.type === "dialogue") p.className = "dialogue";
    else if (item.type === "thought") p.className = "thought";
    else if (item.type === "radio" || item.type === "telepathy") p.className = item.type;
    else p.className = "narration";

    appendFormattedText(p, item.text);

    // Bookmark by double-click is handled once on #chapterBody (event delegation)
    return p;
  }

  function populateNavigation(book) {
    bookTitleBtn.textContent = `${book.title} • ${book.subtitle || ""}`;
    drawerBookTitle.textContent = `${book.title} — ${book.subtitle || ""}`;
    footerNote.textContent = book.footerNote || `${book.title}`;

    chapterSelect.innerHTML = "";
    tocList.innerHTML = "";

    (book.chapters || []).forEach((ch, idx) => {
      const opt = document.createElement("option");
      opt.value = idx;
      opt.textContent = `${ch.badge}: ${ch.title}`;
      chapterSelect.appendChild(opt);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toc-item";
      btn.dataset.index = idx;

      const bSpan = document.createElement("span");
      bSpan.className = "toc-badge";
      bSpan.textContent = ch.badge;

      const tSpan = document.createElement("span");
      tSpan.className = "toc-name";
      tSpan.textContent = ch.title;

      btn.appendChild(bSpan);
      btn.appendChild(tSpan);
      btn.addEventListener("click", () => {
        loadChapter(idx, { scrollTop: 0 });
        closeDrawer();
      });
      tocList.appendChild(btn);
    });

    renderGalleryTab(book);
    renderBookmarksTab();
  }

  function renderGalleryTab(book) {
    galleryList.innerHTML = "";
    const imgs = collectBookImages(book);
    if (!imgs.length) {
      const empty = document.createElement("p");
      empty.className = "drawer-sub";
      empty.textContent = "Bộ truyện này chưa có tranh minh họa.";
      galleryList.appendChild(empty);
      return;
    }

    const grid = document.createElement("div");
    grid.className = "gallery-grid";
    imgs.forEach((imgItem, i) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "gallery-thumb";

      const thumb = document.createElement("img");
      thumb.src = imgItem.src;
      thumb.alt = imgItem.alt || imgItem.caption || `Tranh ${i + 1}`;
      thumb.loading = "lazy";

      const cap = document.createElement("span");
      cap.textContent = imgItem.caption || `Minh họa ${i + 1}`;

      card.appendChild(thumb);
      card.appendChild(cap);
      card.addEventListener("click", () => {
        currentLightboxItems = imgs;
        openLightbox(i, false);
      });
      grid.appendChild(card);
    });
    galleryList.appendChild(grid);
  }

  function renderBookmarksTab() {
    bookmarkList.innerHTML = "";
    const book = getActiveBook();
    const list = state.bookmarks.filter((b) => b.bookId === book.id);

    if (!list.length) {
      const p = document.createElement("p");
      p.className = "drawer-sub";
      p.textContent = "Chưa có dấu trang nào. Bấm nút Dấu trang ở đầu chương hoặc nhấp đúp vào bất kỳ đoạn văn nào để lưu lại.";
      bookmarkList.appendChild(p);
      return;
    }

    list.forEach((bm) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "bookmark-item";

      const meta = document.createElement("span");
      meta.className = "toc-badge";
      meta.textContent = `${bm.chapterTitle}${bm.paraIndex != null ? ` • Đoạn ${bm.paraIndex + 1}` : ""}`;

      const prev = document.createElement("span");
      prev.className = "toc-name";
      prev.textContent = bm.preview;

      btn.appendChild(meta);
      btn.appendChild(prev);
      btn.addEventListener("click", () => {
        loadChapter(bm.chapterIndex, { paraIndex: bm.paraIndex });
        closeDrawer();
      });
      bookmarkList.appendChild(btn);
    });
  }

  function toggleBookmark(bookId, chIdx, paraIndex, previewText) {
    const book = window.NOVEL_LIBRARY.getBook(bookId);
    const ch = book.chapters[chIdx];
    const existingIdx = state.bookmarks.findIndex(
      (b) => b.bookId === bookId && b.chapterIndex === chIdx && b.paraIndex === paraIndex
    );
    if (existingIdx >= 0) {
      state.bookmarks.splice(existingIdx, 1);
      showToast("Đã bỏ dấu trang");
    } else {
      state.bookmarks.unshift({
        bookId,
        chapterIndex: chIdx,
        chapterTitle: `${ch.badge}: ${ch.title}`,
        paraIndex,
        preview: (previewText || ch.title).slice(0, 95) + ((previewText || "").length > 95 ? "..." : ""),
        createdAt: Date.now()
      });
      showToast(paraIndex != null ? "Đã lưu dấu trang tại đoạn văn" : "Đã lưu dấu trang chương");
    }
    saveState();
    renderBookmarksTab();
    updateBookmarkBtnState(bookId, chIdx);
  }

  function updateBookmarkBtnState(bookId, chIdx) {
    const hasChBookmark = state.bookmarks.some(
      (b) => b.bookId === bookId && b.chapterIndex === chIdx && b.paraIndex == null
    );
    bookmarkChapterBtn.classList.toggle("active", hasChBookmark);
  }

  function loadChapter(index, opts = {}) {
    const book = getActiveBook();
    if (!book || !book.chapters.length) return;
    if (!tts.advancing) ttsStop();

    const safeIdx = Math.max(0, Math.min(index, book.chapters.length - 1));
    const prog = getBookProgress(book.id);
    prog.chapterIndex = safeIdx;
    if (opts.scrollTop != null) prog.scrollY = opts.scrollTop;
    saveState();

    const ch = book.chapters[safeIdx];
    chapterSelect.value = safeIdx;
    chapterBadge.textContent = ch.badge;
    chapterTitle.textContent = ch.title;

    const mins = estimateReadingTime(ch.content);
    const paraCount = (ch.content || []).filter((i) => i.type !== "scene-break" && i.type !== "image").length;
    chapterMeta.textContent = `Ước tính ${mins} phút đọc • ${paraCount} đoạn`;

    if (ch.epigraph && ch.epigraph.quote) {
      epigraphBox.classList.remove("hidden");
      document.getElementById("epigraphQuote").textContent = ch.epigraph.quote;
      document.getElementById("epigraphSource").textContent = ch.epigraph.source || "";
    } else {
      epigraphBox.classList.add("hidden");
    }

    chapterBody.innerHTML = "";
    const frag = document.createDocumentFragment();
    (ch.content || []).forEach((item, i) => {
      frag.appendChild(renderBlock(item, i, book, safeIdx));
    });
    chapterBody.appendChild(frag);

    document.querySelectorAll(".toc-item").forEach((el, i) => {
      el.classList.toggle("active", i === safeIdx);
    });

    prevTopBtn.disabled = safeIdx === 0;
    prevBottomBtn.disabled = safeIdx === 0;
    nextTopBtn.disabled = safeIdx === book.chapters.length - 1;
    nextBottomBtn.disabled = safeIdx === book.chapters.length - 1;
    updateBookmarkBtnState(book.id, safeIdx);
    if (typeof syncBottomBar === "function" && typeof bottomBar !== "undefined") syncBottomBar();

    if (opts.paraIndex != null) {
      const target = chapterBody.querySelector(`[data-para-index="${opts.paraIndex}"]`);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.classList.add("bookmarked-para");
        setTimeout(() => target.classList.remove("bookmarked-para"), 1800);
      }
    } else if (opts.restoreScroll && prog.scrollY > 0) {
      requestAnimationFrame(() => window.scrollTo({ top: prog.scrollY, behavior: "instant" }));
    } else {
      window.scrollTo({ top: 0, behavior: opts.instant ? "instant" : "smooth" });
    }

    updateProgress();

    if (tts.advancing) {
      tts.advancing = false;
      ttsPlayFrom(0);
    }
  }

  async function switchBook(bookId) {
    showToast("Đang tải truyện…");
    try {
      await window.NOVEL_LIBRARY.loadBook(bookId);
    } catch (err) {
      showToast("Không tải được truyện. Kiểm tra kết nối mạng và thử lại.");
      return;
    }
    ttsStop();
    state.currentBookId = bookId;
    saveState();
    const book = getActiveBook();
    populateNavigation(book);
    const prog = getBookProgress(book.id);
    loadChapter(prog.chapterIndex || 0, { restoreScroll: true });
    closeAllModals();
  }

  function applySettings() {
    document.body.setAttribute("data-theme", state.theme);
    document.documentElement.style.setProperty("--font-size", `${state.fontSize}px`);
    fontSizeDisplay.textContent = `${state.fontSize}px`;

    const spacingMap = {
      compact: { lh: "1.68", ps: "0.95rem" },
      relaxed: { lh: "1.92", ps: "1.32rem" },
      spacious: { lh: "2.18", ps: "1.72rem" }
    };
    const sp = spacingMap[state.spacing] || spacingMap.relaxed;
    document.documentElement.style.setProperty("--line-height", sp.lh);
    document.documentElement.style.setProperty("--para-spacing", sp.ps);

    const widthMap = {
      narrow: "38rem",
      medium: "46rem",
      wide: "56rem"
    };
    document.documentElement.style.setProperty("--reader-width", widthMap[state.width] || widthMap.medium);

    const fontMap = {
      serif: "'Lora', 'Georgia', 'Times New Roman', serif",
      sans: "'Inter', 'Segoe UI', system-ui, sans-serif"
    };
    document.documentElement.style.setProperty("--font-reader", fontMap[state.font] || fontMap.serif);

    chapterBody.classList.toggle("highlight-dialogue", !!state.dialogueHighlight);
    chapterBody.classList.toggle("indent-paras", !!state.indentParas);

    document.querySelectorAll(".theme-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.setTheme === state.theme);
    });
    document.querySelectorAll(".spacing-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.setSpacing === state.spacing);
    });
    document.querySelectorAll(".width-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.setWidth === state.width);
    });
    document.querySelectorAll(".font-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.setFont === state.font);
    });
    document.getElementById("toggleDialogueBtn").classList.toggle("active", !!state.dialogueHighlight);
    document.getElementById("toggleIndentBtn").classList.toggle("active", !!state.indentParas);

    saveState();
  }

  // Drawer Controls
  function openDrawer() {
    drawerBackdrop.classList.remove("hidden");
    requestAnimationFrame(() => drawer.classList.add("open"));
  }

  function closeDrawer() {
    drawer.classList.remove("open");
    setTimeout(() => drawerBackdrop.classList.add("hidden"), 250);
  }

  document.getElementById("tocToggleBtn").addEventListener("click", openDrawer);
  document.getElementById("closeDrawerBtn").addEventListener("click", closeDrawer);
  drawerBackdrop.addEventListener("click", closeDrawer);

  document.querySelectorAll(".drawer-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.tab;
      document.querySelectorAll(".drawer-tab").forEach((t) => t.classList.toggle("active", t === tab));
      tocList.classList.toggle("hidden", target !== "toc");
      galleryList.classList.toggle("hidden", target !== "gallery");
      bookmarkList.classList.toggle("hidden", target !== "bookmarks");
    });
  });

  // Modals
  function closeAllModals() {
    libraryModal.classList.add("hidden");
    glossaryModal.classList.add("hidden");
    searchModal.classList.add("hidden");
  }

  function openLibraryModal() {
    closeAllModals();
    bookGrid.innerHTML = "";
    const activeBook = getActiveBook();
    window.NOVEL_LIBRARY.getBooks().forEach((b) => {
      const card = document.createElement("div");
      card.className = `book-card ${b.id === activeBook.id ? "active" : ""}`;

      const coverWrap = document.createElement("div");
      coverWrap.className = "book-cover-wrap";
      if (b.cover) {
        const img = document.createElement("img");
        img.src = b.cover;
        img.alt = b.title;
        coverWrap.appendChild(img);
      } else {
        const ph = document.createElement("div");
        ph.className = "book-cover-placeholder";
        ph.textContent = b.title;
        coverWrap.appendChild(ph);
      }

      const info = document.createElement("div");
      info.className = "book-card-info";

      const tag = document.createElement("span");
      tag.className = "book-card-tag";
      tag.textContent = `${window.NOVEL_LIBRARY.chapterCount(b)} chương/phần`;

      const title = document.createElement("h3");
      title.className = "book-card-title";
      title.textContent = `${b.title} — ${b.subtitle || ""}`;

      const desc = document.createElement("p");
      desc.className = "book-card-desc";
      desc.textContent = b.description || "";

      const prog = getBookProgress(b.id);
      const actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.className = "nav-btn nav-btn-primary";
      actionBtn.textContent = (prog.chapterIndex || 0) > 0 || prog.scrollY > 0
        ? `Đọc tiếp (phần ${(prog.chapterIndex || 0) + 1})`
        : "Bắt đầu đọc";
      actionBtn.addEventListener("click", () => switchBook(b.id));

      info.appendChild(tag);
      info.appendChild(title);
      info.appendChild(desc);
      info.appendChild(actionBtn);
      card.appendChild(coverWrap);
      card.appendChild(info);
      bookGrid.appendChild(card);
    });
    libraryModal.classList.remove("hidden");
  }

  function openGlossaryModal() {
    closeAllModals();
    const book = getActiveBook();
    glossaryBody.innerHTML = "";

    if (book.glossaryNote) {
      const note = document.createElement("p");
      note.className = "drawer-sub";
      note.style.marginBottom = "1rem";
      note.textContent = book.glossaryNote;
      glossaryBody.appendChild(note);
    }

    if (Array.isArray(book.visualRefs) && book.visualRefs.length) {
      const h = document.createElement("h3");
      h.className = "section-heading";
      h.textContent = "Tài Liệu & Sơ Đồ Trực Quan";
      glossaryBody.appendChild(h);

      const grid = document.createElement("div");
      grid.className = "gallery-grid";
      grid.style.marginBottom = "1.5rem";
      book.visualRefs.forEach((v) => {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "gallery-thumb";
        const im = document.createElement("img");
        im.src = v.src;
        im.alt = v.caption;
        const sp = document.createElement("span");
        sp.textContent = v.caption;
        card.appendChild(im);
        card.appendChild(sp);
        card.addEventListener("click", () => {
          currentLightboxItems = book.visualRefs;
          const idx = book.visualRefs.indexOf(v);
          openLightbox(Math.max(0, idx), false);
        });
        grid.appendChild(card);
      });
      glossaryBody.appendChild(grid);
    }

    if (Array.isArray(book.characters) && book.characters.length) {
      const h = document.createElement("h3");
      h.className = "section-heading";
      h.textContent = "Hồ Sơ Nhân Vật";
      glossaryBody.appendChild(h);

      const grid = document.createElement("div");
      grid.className = "char-grid";
      book.characters.forEach((c) => {
        const card = document.createElement("div");
        card.className = "char-card";
        card.innerHTML = `<div class="char-name"></div><div class="char-role"></div><p class="char-bio"></p>`;
        card.querySelector(".char-name").textContent = c.name;
        card.querySelector(".char-role").textContent = c.role;
        card.querySelector(".char-bio").textContent = c.bio;
        grid.appendChild(card);
      });
      glossaryBody.appendChild(grid);
    }

    if (Array.isArray(book.pronouns) && book.pronouns.length) {
      const h = document.createElement("h3");
      h.className = "section-heading";
      h.textContent = "Quy Ước Xưng Hô";
      glossaryBody.appendChild(h);

      const table = document.createElement("table");
      table.className = "glossary-table";
      table.innerHTML = `<thead><tr><th>Cặp nhân vật</th><th>Cách xưng hô</th></tr></thead><tbody></tbody>`;
      const tbody = table.querySelector("tbody");
      book.pronouns.forEach((p) => {
        const tr = document.createElement("tr");
        const td1 = document.createElement("td");
        td1.style.fontWeight = "600";
        td1.textContent = p.pair;
        const td2 = document.createElement("td");
        td2.textContent = p.rule;
        tr.appendChild(td1);
        tr.appendChild(td2);
        tbody.appendChild(tr);
      });
      glossaryBody.appendChild(table);
    }

    if (Array.isArray(book.terms) && book.terms.length) {
      const h = document.createElement("h3");
      h.className = "section-heading";
      h.textContent = "Thuật Ngữ & Quân Giới";
      glossaryBody.appendChild(h);

      const table = document.createElement("table");
      table.className = "glossary-table";
      table.innerHTML = `<thead><tr><th>Thuật ngữ</th><th>Giải nghĩa</th></tr></thead><tbody></tbody>`;
      const tbody = table.querySelector("tbody");
      book.terms.forEach((t) => {
        const tr = document.createElement("tr");
        const td1 = document.createElement("td");
        td1.style.fontWeight = "600";
        td1.textContent = t.term;
        const td2 = document.createElement("td");
        td2.textContent = t.meaning;
        tr.appendChild(td1);
        tr.appendChild(td2);
        tbody.appendChild(tr);
      });
      glossaryBody.appendChild(table);
    }

    glossaryModal.classList.remove("hidden");
  }

  function openSearchModal() {
    closeAllModals();
    searchModal.classList.remove("hidden");
    searchInput.focus();
    searchInput.select();
  }

  function runSearch(query) {
    const q = query.trim().toLowerCase();
    searchResults.innerHTML = "";
    if (q.length < 2) {
      searchResults.innerHTML = `<p class="drawer-sub">Nhập ít nhất 2 ký tự để tìm kiếm trong bộ truyện hiện tại...</p>`;
      return;
    }
    const book = getActiveBook();
    const hits = [];
    (book.chapters || []).forEach((ch, chIdx) => {
      (ch.content || []).forEach((item, pIdx) => {
        if (!item.text) return;
        const lower = item.text.toLowerCase();
        const pos = lower.indexOf(q);
        if (pos >= 0) {
          hits.push({ chIdx, pIdx, ch, text: item.text, pos });
        }
      });
    });

    if (!hits.length) {
      searchResults.innerHTML = `<p class="drawer-sub">Không tìm thấy kết quả phù hợp.</p>`;
      return;
    }

    hits.slice(0, 40).forEach((hit) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-result-item";

      const meta = document.createElement("div");
      meta.className = "search-result-meta";
      meta.textContent = `${hit.ch.badge}: ${hit.ch.title} • Đoạn ${hit.pIdx + 1}`;

      const snip = document.createElement("div");
      snip.className = "search-result-snippet";
      const start = Math.max(0, hit.pos - 45);
      const end = Math.min(hit.text.length, hit.pos + q.length + 75);
      const prefix = start > 0 ? "..." : "";
      const suffix = end < hit.text.length ? "..." : "";
      const before = hit.text.slice(start, hit.pos);
      const match = hit.text.slice(hit.pos, hit.pos + q.length);
      const after = hit.text.slice(hit.pos + q.length, end);

      snip.appendChild(document.createTextNode(prefix + before));
      const mark = document.createElement("mark");
      mark.textContent = match;
      snip.appendChild(mark);
      snip.appendChild(document.createTextNode(after + suffix));

      btn.appendChild(meta);
      btn.appendChild(snip);
      btn.addEventListener("click", () => {
        closeAllModals();
        loadChapter(hit.chIdx, { paraIndex: hit.pIdx });
      });
      searchResults.appendChild(btn);
    });
  }

  let searchTimer = null;
  searchInput.addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    const v = e.target.value;
    searchTimer = setTimeout(() => runSearch(v), 180);
  });

  // Double-click (or double-tap) a paragraph to bookmark it
  chapterBody.addEventListener("dblclick", (e) => {
    const p = e.target.closest("p[data-para-index]");
    if (!p) return;
    const book = getActiveBook();
    const chIdx = getBookProgress(book.id).chapterIndex || 0;
    const idx = parseInt(p.dataset.paraIndex, 10);
    const item = (book.chapters[chIdx].content || [])[idx] || {};
    toggleBookmark(book.id, chIdx, idx, item.text || p.textContent);
    p.classList.add("bookmarked-para");
    setTimeout(() => p.classList.remove("bookmarked-para"), 1400);
  });

  // Lightbox Logic
  function openLightboxBySrc(src, showAlt = false) {
    const book = getActiveBook();
    currentLightboxItems = collectBookImages(book);
    const idx = currentLightboxItems.findIndex(
      (i) => i.src === src || i.srcOriginal === src || i.srcTranslated === src
    );
    openLightbox(Math.max(0, idx), showAlt);
  }

  function openLightbox(idx, showAlt = false) {
    if (!currentLightboxItems.length) return;
    currentLightboxIndex = (idx + currentLightboxItems.length) % currentLightboxItems.length;
    currentLightboxShowOriginal = showAlt;
    renderLightbox();
    lightbox.classList.remove("hidden");
  }

  function renderLightbox() {
    const item = currentLightboxItems[currentLightboxIndex];
    if (!item) return;
    const altSrc = item.srcTranslated || item.srcOriginal || "";
    const isDefaultOriginal = !!item.srcTranslated;
    lightboxToggleLangBtn.classList.toggle("hidden", !altSrc);
    if (altSrc) {
      lightboxImg.src = currentLightboxShowOriginal ? altSrc : item.src;
      lightboxToggleLangBtn.textContent = currentLightboxShowOriginal
        ? (isDefaultOriginal ? "Xem bản gốc (EN)" : "Xem bản Việt hóa")
        : (isDefaultOriginal ? "Xem bản Việt hóa" : "Xem bản gốc (EN)");
    } else {
      lightboxImg.src = item.src;
    }
    lightboxCaption.textContent = `${currentLightboxIndex + 1}/${currentLightboxItems.length} — ${item.caption || item.alt || ""}`;
  }

  function closeLightbox() {
    lightbox.classList.add("hidden");
  }

  lightboxToggleLangBtn.addEventListener("click", () => {
    currentLightboxShowOriginal = !currentLightboxShowOriginal;
    renderLightbox();
  });
  lightboxPrevBtn.addEventListener("click", () => openLightbox(currentLightboxIndex - 1, false));
  lightboxNextBtn.addEventListener("click", () => openLightbox(currentLightboxIndex + 1, false));
  lightboxCloseBtn.addEventListener("click", closeLightbox);
  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });

  // Button Events
  document.getElementById("libraryBtn").addEventListener("click", openLibraryModal);
  bookTitleBtn.addEventListener("click", openLibraryModal);
  document.getElementById("glossaryBtn").addEventListener("click", openGlossaryModal);
  document.getElementById("searchBtn").addEventListener("click", openSearchModal);

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", closeAllModals);
  });
  [libraryModal, glossaryModal, searchModal].forEach((m) => {
    m.addEventListener("click", (e) => {
      if (e.target === m) closeAllModals();
    });
  });

  settingsToggleBtn.addEventListener("click", () => {
    settingsPanel.classList.toggle("hidden");
    settingsToggleBtn.classList.toggle("active", !settingsPanel.classList.contains("hidden"));
  });

  document.querySelectorAll(".theme-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.theme = btn.dataset.setTheme;
      applySettings();
    });
  });

  document.getElementById("decreaseFontBtn").addEventListener("click", () => {
    if (state.fontSize > 14) {
      state.fontSize -= 1;
      applySettings();
    }
  });
  document.getElementById("increaseFontBtn").addEventListener("click", () => {
    if (state.fontSize < 26) {
      state.fontSize += 1;
      applySettings();
    }
  });
  document.getElementById("resetFontBtn").addEventListener("click", () => {
    state.fontSize = 18;
    applySettings();
  });

  document.querySelectorAll(".spacing-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.spacing = btn.dataset.setSpacing;
      applySettings();
    });
  });

  document.querySelectorAll(".width-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.width = btn.dataset.setWidth;
      applySettings();
    });
  });

  document.querySelectorAll(".font-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.font = btn.dataset.setFont;
      applySettings();
    });
  });

  document.getElementById("toggleDialogueBtn").addEventListener("click", () => {
    state.dialogueHighlight = !state.dialogueHighlight;
    applySettings();
  });

  document.getElementById("toggleIndentBtn").addEventListener("click", () => {
    state.indentParas = !state.indentParas;
    applySettings();
  });

  bookmarkChapterBtn.addEventListener("click", () => {
    const book = getActiveBook();
    const prog = getBookProgress(book.id);
    toggleBookmark(book.id, prog.chapterIndex || 0, null, null);
  });

  chapterSelect.addEventListener("change", (e) => {
    loadChapter(parseInt(e.target.value, 10), { scrollTop: 0 });
  });
  prevTopBtn.addEventListener("click", () => {
    const prog = getBookProgress(getActiveBook().id);
    loadChapter((prog.chapterIndex || 0) - 1, { scrollTop: 0 });
  });
  nextTopBtn.addEventListener("click", () => {
    const prog = getBookProgress(getActiveBook().id);
    loadChapter((prog.chapterIndex || 0) + 1, { scrollTop: 0 });
  });
  prevBottomBtn.addEventListener("click", () => {
    const prog = getBookProgress(getActiveBook().id);
    loadChapter((prog.chapterIndex || 0) - 1, { scrollTop: 0 });
  });
  nextBottomBtn.addEventListener("click", () => {
    const prog = getBookProgress(getActiveBook().id);
    loadChapter((prog.chapterIndex || 0) + 1, { scrollTop: 0 });
  });
  scrollTopBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (!lightbox.classList.contains("hidden")) {
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") openLightbox(currentLightboxIndex - 1, false);
      else if (e.key === "ArrowRight") openLightbox(currentLightboxIndex + 1, false);
      return;
    }

    if (e.key === "Escape") {
      closeAllModals();
      closeDrawer();
      return;
    }

    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSearchModal();
      return;
    }

    const book = getActiveBook();
    const prog = getBookProgress(book.id);
    const cur = prog.chapterIndex || 0;
    if (e.key === "ArrowLeft" && cur > 0) {
      loadChapter(cur - 1, { scrollTop: 0 });
    } else if (e.key === "ArrowRight" && cur < book.chapters.length - 1) {
      loadChapter(cur + 1, { scrollTop: 0 });
    }
  });

  // Scroll Progress + Auto-Save Scroll Position
  let scrollSaveTimer = null;
  function updateProgress() {
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const pct = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
    progressBar.style.width = `${pct}%`;

    clearTimeout(scrollSaveTimer);
    scrollSaveTimer = setTimeout(() => {
      const book = getActiveBook();
      if (book) {
        const prog = getBookProgress(book.id);
        prog.scrollY = Math.round(window.scrollY);
        saveState();
      }
    }, 250);
  }
  let scrollTicking = false;
  window.addEventListener("scroll", () => {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(() => { scrollTicking = false; updateProgress(); });
  }, { passive: true });

  // ===== Tự đọc (Text-to-Speech) =====
  const synth = window.speechSynthesis;
  const tts = { open: false, playing: false, paused: false, idx: -1, token: 0, advancing: false, voices: [] };
  const ttsBar = document.getElementById("ttsBar");
  const ttsPlayBtn = document.getElementById("ttsPlay");
  const ttsStatus = document.getElementById("ttsStatus");
  const ttsRateSel = document.getElementById("ttsRate");
  const ttsVoiceSel = document.getElementById("ttsVoice");
  const ttsAutoNext = document.getElementById("ttsAutoNext");

  function ttsParas() {
    return Array.from(chapterBody.querySelectorAll("p[data-para-index]"));
  }

  function ttsClean(text) {
    return String(text || "").replace(/\*/g, "").replace(/\s+/g, " ").trim();
  }

  function ttsChunks(text) {
    const sentences = text.match(/[^.!?…。]+[.!?…。]*\s*/g) || [text];
    const out = [];
    let cur = "";
    sentences.forEach((s) => {
      if ((cur + s).length > 180 && cur) { out.push(cur); cur = s; }
      else cur += s;
    });
    if (cur.trim()) out.push(cur);
    return out;
  }

  function ttsLoadVoices() {
    tts.voices = synth.getVoices();
    const sorted = tts.voices.slice().sort((a, b) => {
      const av = /^vi/i.test(a.lang) ? 0 : 1, bv = /^vi/i.test(b.lang) ? 0 : 1;
      return av - bv || a.name.localeCompare(b.name);
    });
    ttsVoiceSel.innerHTML = "";
    sorted.forEach((v) => {
      const o = document.createElement("option");
      o.value = v.name;
      o.textContent = `${v.name} (${v.lang})`;
      ttsVoiceSel.appendChild(o);
    });
    const saved = sorted.find((v) => v.name === state.ttsVoice);
    const pick = saved || sorted.find((v) => /^vi/i.test(v.lang)) || sorted[0];
    if (pick) ttsVoiceSel.value = pick.name;
  }

  function ttsSetStatus(msg) { ttsStatus.textContent = msg; }

  function ttsUpdateUI() {
    ttsPlayBtn.textContent = tts.playing && !tts.paused ? "⏸" : "▶";
    document.getElementById("ttsBtn").classList.toggle("active", tts.open);
  }

  function ttsHighlight(i) {
    chapterBody.querySelectorAll(".tts-current").forEach((el) => el.classList.remove("tts-current"));
    const el = ttsParas()[i];
    if (el) {
      el.classList.add("tts-current");
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function ttsPlayFrom(i) {
    if (!synth) { showToast("Trình duyệt không hỗ trợ đọc văn bản"); return; }
    const paras = ttsParas();
    synth.cancel();
    const token = ++tts.token;
    if (i < 0) i = 0;
    if (i >= paras.length) { ttsFinishChapter(); return; }
    tts.idx = i;
    tts.playing = true;
    tts.paused = false;
    ttsHighlight(i);
    ttsSetStatus(`Đang đọc đoạn ${i + 1}/${paras.length}`);
    ttsUpdateUI();

    const text = ttsClean(paras[i].textContent);
    const chunks = text ? ttsChunks(text) : [];
    if (!chunks.length) { ttsPlayFrom(i + 1); return; }

    const voice = tts.voices.find((v) => v.name === ttsVoiceSel.value);
    chunks.forEach((chunk, ci) => {
      const u = new SpeechSynthesisUtterance(chunk);
      u.rate = parseFloat(state.ttsRate) || 1;
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "vi-VN";
      u.onerror = (e) => {
        if (token !== tts.token || e.error === "canceled" || e.error === "interrupted") return;
        ttsStop();
        showToast("Lỗi đọc: " + e.error);
      };
      if (ci === chunks.length - 1) {
        u.onend = () => { if (token === tts.token) ttsPlayFrom(i + 1); };
      }
      synth.speak(u);
    });
  }

  function ttsFinishChapter() {
    const book = getActiveBook();
    const cur = getBookProgress(book.id).chapterIndex || 0;
    if (state.ttsAutoNext && cur < book.chapters.length - 1) {
      tts.advancing = true;
      tts.token++;
      loadChapter(cur + 1, { scrollTop: 0, instant: true });
      tts.advancing = false;
    } else {
      ttsStop();
      ttsSetStatus("Đã đọc xong");
    }
  }

  function ttsStop() {
    tts.token++;
    if (synth) synth.cancel();
    tts.playing = false;
    tts.paused = false;
    tts.idx = -1;
    if (typeof chapterBody !== "undefined") {
      chapterBody.querySelectorAll(".tts-current").forEach((el) => el.classList.remove("tts-current"));
    }
    ttsSetStatus("Sẵn sàng");
    ttsUpdateUI();
  }

  function ttsToggle() {
    if (!tts.playing) {
      // start from the paragraph nearest the middle of the viewport
      const paras = ttsParas();
      let start = 0;
      const mid = window.innerHeight * 0.4;
      for (let k = 0; k < paras.length; k++) {
        if (paras[k].getBoundingClientRect().bottom > mid) { start = k; break; }
        start = k;
      }
      ttsPlayFrom(start);
    } else if (tts.paused) {
      synth.resume();
      tts.paused = false;
      ttsSetStatus(`Đang đọc đoạn ${tts.idx + 1}/${ttsParas().length}`);
      ttsUpdateUI();
    } else {
      synth.pause();
      tts.paused = true;
      ttsSetStatus("Đã tạm dừng");
      ttsUpdateUI();
    }
  }

  function ttsOpenBar(open) {
    tts.open = open;
    ttsBar.classList.toggle("hidden", !open);
    document.body.classList.toggle("tts-open", open);
    if (!open) ttsStop();
    ttsUpdateUI();
  }

  if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
    document.getElementById("ttsBtn").addEventListener("click", () => showToast("Trình duyệt này không hỗ trợ tự đọc"));
  } else {
    ttsLoadVoices();
    if (synth.onvoiceschanged !== undefined) synth.onvoiceschanged = ttsLoadVoices;
    ttsRateSel.value = String(state.ttsRate);
    if (ttsRateSel.value !== String(state.ttsRate)) ttsRateSel.value = "1";
    ttsAutoNext.checked = !!state.ttsAutoNext;

    document.getElementById("ttsBtn").addEventListener("click", () => {
      ttsOpenBar(!tts.open);
      if (tts.open && !tts.voices.some((v) => /^vi/i.test(v.lang))) {
        showToast("Máy chưa có giọng tiếng Việt, hãy cài thêm giọng vi-VN trong hệ điều hành");
      }
    });
    document.getElementById("ttsClose").addEventListener("click", () => ttsOpenBar(false));
    ttsPlayBtn.addEventListener("click", ttsToggle);
    document.getElementById("ttsStop").addEventListener("click", ttsStop);
    document.getElementById("ttsPrev").addEventListener("click", () => ttsPlayFrom(Math.max(0, tts.idx - 1)));
    document.getElementById("ttsNext").addEventListener("click", () => ttsPlayFrom(tts.idx < 0 ? 0 : tts.idx + 1));
    ttsRateSel.addEventListener("change", () => {
      state.ttsRate = parseFloat(ttsRateSel.value);
      saveState();
      if (tts.playing && !tts.paused) ttsPlayFrom(tts.idx);
    });
    ttsVoiceSel.addEventListener("change", () => {
      state.ttsVoice = ttsVoiceSel.value;
      saveState();
      if (tts.playing && !tts.paused) ttsPlayFrom(tts.idx);
    });
    ttsAutoNext.addEventListener("change", () => {
      state.ttsAutoNext = ttsAutoNext.checked;
      saveState();
    });
    // While the player is open, a single click on a paragraph reads from there
    chapterBody.addEventListener("click", (e) => {
      if (!tts.open || window.getSelection().toString()) return;
      const p = e.target.closest("p[data-para-index]");
      if (p) ttsPlayFrom(ttsParas().indexOf(p));
    });
    window.addEventListener("beforeunload", () => synth.cancel());
  }

  // ===== UX v2: settings sheet, bottom bar, immersive mode =====
  const settingsBackdrop = document.getElementById("settingsBackdrop");
  function syncSettingsUI() {
    const open = !settingsPanel.classList.contains("hidden");
    settingsBackdrop.classList.toggle("hidden", !open);
    settingsToggleBtn.classList.toggle("active", open);
    syncBottomBar();
  }
  function closeSettings() {
    settingsPanel.classList.add("hidden");
    syncSettingsUI();
  }
  settingsToggleBtn.addEventListener("click", syncSettingsUI);
  settingsBackdrop.addEventListener("click", closeSettings);
  document.getElementById("settingsCloseBtn").addEventListener("click", closeSettings);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSettings(); });

  const bottomBar = document.getElementById("bottomBar");
  function syncBottomBar() {
    bottomBar.querySelectorAll("button[data-proxy]").forEach((b) => {
      const t = document.getElementById(b.dataset.proxy);
      b.classList.toggle("is-disabled", !!t.disabled);
      b.classList.toggle("is-active", t.classList.contains("active"));
    });
  }
  bottomBar.querySelectorAll("button[data-proxy]").forEach((b) => {
    b.addEventListener("click", () => {
      document.getElementById(b.dataset.proxy).click();
      setTimeout(syncBottomBar, 30);
    });
  });
  document.getElementById("ttsBtn").addEventListener("click", () => setTimeout(syncBottomBar, 30));

  // Hide header/bottom bar while scrolling down, show when scrolling up
  let lastY = window.scrollY;
  window.addEventListener("scroll", () => {
    const y = window.scrollY;
    const dy = y - lastY;
    if (Math.abs(dy) > 8) {
      const open = !settingsPanel.classList.contains("hidden");
      document.body.classList.toggle("ui-hidden", dy > 0 && y > 160 && !open);
      lastY = y;
    }
  }, { passive: true });

  // Tap the text (mobile) to show/hide the bars
  chapterBody.addEventListener("click", (e) => {
    if (!window.matchMedia("(max-width: 719px)").matches) return;
    if (tts.open || window.getSelection().toString()) return;
    if (e.target.closest("button, a, img, select")) return;
    document.body.classList.toggle("ui-hidden");
  });

  const THEME_COLORS = { light: "#f4f5f7", sepia: "#efe6d2", dark: "#0f172a", amoled: "#000000" };
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const origApply = applySettings;
  applySettings = function () { origApply(); if (themeMeta) themeMeta.content = THEME_COLORS[state.theme] || "#efe6d2"; };

  // Initialize
  applySettings();
  const initialBook = getActiveBook();
  if (initialBook) {
    window.NOVEL_LIBRARY.loadBook(initialBook.id)
      .then(() => {
        populateNavigation(initialBook);
        const prog = getBookProgress(initialBook.id);
        loadChapter(prog.chapterIndex || 0, { restoreScroll: true, instant: true });
      })
      .catch(() => {
        chapterBody.innerHTML = "";
        const msg = document.createElement("p");
        msg.className = "loading-note";
        msg.textContent = "Không tải được truyện. Kiểm tra kết nối mạng rồi tải lại trang.";
        chapterBody.appendChild(msg);
      });
  }
})();
