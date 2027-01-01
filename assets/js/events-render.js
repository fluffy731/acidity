/**
 * Renders VENUE_EVENTS (assets/js/events-data.js) into every section that
 * needs to agree: homepage Hero, What's On cards, Programme Index, Upcoming
 * Sessions and the Availability calendar's data-events attribute (index.html),
 * plus the running order (events.html). Registered before main.js so the
 * DOM is hydrated before initWhatsOnCarousel() / initAvailabilityCalendar()
 * read it.
 */

(function () {
  const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function toDateObj(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function weekdayShort(iso) { return WEEKDAYS_SHORT[toDateObj(iso).getDay()]; }
  function dayNum(iso) { return toDateObj(iso).getDate(); }
  function monthShort(iso) { return MONTHS_SHORT[toDateObj(iso).getMonth()]; }
  function monthLong(iso) { return MONTHS_LONG[toDateObj(iso).getMonth()]; }
  function yearOf(iso) { return toDateObj(iso).getFullYear(); }

  function melbourneNow() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Australia/Melbourne',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date());
    const map = {};
    parts.forEach(p => { map[p.type] = p.value; });
    return { date: `${map.year}-${map.month}-${map.day}`, time: `${map.hour}:${map.minute}` };
  }

  function fmt12(t) {
    if (!t) return null;
    const [h, m] = t.split(':').map(Number);
    const ampm = h >= 12 ? 'pm' : 'am';
    let h12 = h % 12; if (h12 === 0) h12 = 12;
    return m === 0 ? `${h12}${ampm}` : `${h12}:${String(m).padStart(2, '0')}${ampm}`;
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function videoMime(file) {
    return /\.mov$/i.test(file || '') ? 'video/quicktime' : 'video/mp4';
  }

  function motionPosterHtml(ev, alt) {
    const posterSrc = `assets/images/${ev.poster}`;
    return `<span class="poster-motion">
      <img class="poster-motion-static" src="${posterSrc}" alt="${escapeHtml(alt)}">
      <video class="poster-motion-video" muted loop playsinline preload="${ev.videoPreload || 'metadata'}" data-hover-video aria-hidden="true">
        <source src="assets/video/${ev.video}" type="${videoMime(ev.video)}">
      </video>
    </span>`;
  }

  function primaryTime(ev) { return ev.music || ev.doors || null; }

  function metaLine(ev) {
    let base = (ev.genres || []).join(' / ');
    if (ev.status === 'free') return (base ? base + ' / ' : '') + 'Free Entry';
    if (ev.status === 'occupied') return base;
    const t = primaryTime(ev);
    return base + (t ? ' / ' + t : '');
  }

  function autoDescription(ev) {
    if (ev.description) return ev.description;
    if (!ev.genres || !ev.genres.length) return null;
    if (ev.artist) {
      return `<strong style="color:var(--cream);">${escapeHtml(ev.artist)}</strong> — ${escapeHtml(ev.genres.join(' · '))}.`;
    }
    return escapeHtml(ev.genres.join(' · ')) + '.';
  }

  function lineupLine(ev) {
    if (!ev.lineup || !ev.lineup.length) return '';
    return ' ' + escapeHtml(ev.lineup.join(', ')) + '.';
  }

  function earlyBirdCountdown(ev, variant) {
    if (!ev.earlyBirdEnds) return '';
    const hasEnded = Date.now() >= Date.parse(ev.earlyBirdEnds);
    const showDates = Array.isArray(ev.showDates) ? ev.showDates : [];
    if (hasEnded && !showDates.length && !ev.earlyBirdShowEnded) return '';
    const modifier = variant ? ` is-${variant}` : '';
    const stateClass = hasEnded ? (showDates.length ? ' is-early-bird-ended' : ` is-ended${ev.postEarlyBirdLabel ? ' is-ticket-alert' : ''}`) : '';
    const postExpiryLabel = ev.postEarlyBirdLabel || 'EARLY BIRD ENDED';
    const offer = ev.earlyBirdPrice && ev.generalPrice ? `<div class="early-bird-offer">
      <span class="early-bird-general">GENERAL <s>${escapeHtml(ev.generalPrice)}</s></span>
      <span class="early-bird-special">EARLY BIRD <strong>${escapeHtml(ev.earlyBirdPrice)}</strong></span>
    </div>` : '';
    const showAttrs = showDates.length ? ` data-show-dates="${escapeHtml(showDates.join('|'))}" data-show-duration-hours="${escapeHtml(ev.showDurationHours || 3)}"` : '';
    return `<div class="early-bird-countdown${modifier}${stateClass}" data-countdown-until="${escapeHtml(ev.earlyBirdEnds)}" data-show-ended="${ev.earlyBirdShowEnded ? 'true' : 'false'}" data-post-expiry-label="${escapeHtml(postExpiryLabel)}"${showAttrs} aria-live="polite">
      ${offer}
      <span class="early-bird-label">${hasEnded && showDates.length ? 'SHOW STARTS IN' : hasEnded ? escapeHtml(postExpiryLabel) : escapeHtml(ev.earlyBirdLabel || 'EARLY BIRD')}</span>
      <span class="early-bird-time"${hasEnded && !showDates.length ? ' hidden' : ''}>Calculating…</span>
    </div>`;
  }

  function initEarlyBirdCountdowns() {
    const countdowns = Array.from(document.querySelectorAll('[data-countdown-until]'));
    if (!countdowns.length) return;

    const countdownValue = remaining => {
      const totalSeconds = Math.max(0, Math.floor(remaining / 1000));
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      return `${days}D ${String(hours).padStart(2, '0')}H ${String(minutes).padStart(2, '0')}M`;
    };

    const melbourneDateKey = timestamp => {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Australia/Melbourne', year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(new Date(timestamp));
      const map = {};
      parts.forEach(part => { if (part.type !== 'literal') map[part.type] = part.value; });
      return `${map.year}-${map.month}-${map.day}`;
    };

    const showLabel = timestamp => new Intl.DateTimeFormat('en-AU', {
      timeZone: 'Australia/Melbourne', weekday: 'short', day: 'numeric', month: 'short',
      hour: 'numeric', minute: '2-digit', hour12: true
    }).format(new Date(timestamp)).replace(':00', '').toUpperCase();

    const showTime = timestamp => new Intl.DateTimeFormat('en-AU', {
      timeZone: 'Australia/Melbourne', hour: 'numeric', minute: '2-digit', hour12: true
    }).format(new Date(timestamp)).replace(':00', '').replace(/\s/g, '').toUpperCase();

    const setTime = (el, value) => {
      const output = el.querySelector('.early-bird-time');
      if (!output) return;
      output.hidden = false;
      if (output.textContent === value) return;
      output.textContent = value;
      output.classList.remove('is-ticking');
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        void output.offsetWidth;
        output.classList.add('is-ticking');
      }
    };

    const updateShowCountdown = (el, now, showDates) => {
      const starts = showDates.map(Date.parse).filter(Number.isFinite).sort((a, b) => a - b);
      if (!starts.length) return false;
      const duration = Number(el.dataset.showDurationHours || 3) * 60 * 60 * 1000;
      const finalEnd = starts[starts.length - 1] + duration;
      const label = el.querySelector('.early-bird-label');
      const output = el.querySelector('.early-bird-time');

      el.classList.add('is-early-bird-ended');
      el.classList.remove('is-ended');

      if (now >= finalEnd) {
        const banner = el.closest('.feature-ticket-banner');
        if (banner) banner.hidden = true;
        el.remove();
        return true;
      }

      const liveStart = starts.find(start => now >= start && now < start + duration);
      if (liveStart) {
        el.classList.add('is-live');
        el.classList.remove('is-urgent');
        if (label) label.textContent = `LIVE NOW — TONIGHT UNTIL ${showTime(liveStart + duration)}`;
        if (output) output.hidden = true;
        return true;
      }

      el.classList.remove('is-live');
      const next = starts.find(start => start > now);
      if (!next) return true;
      const isTonight = melbourneDateKey(next) === melbourneDateKey(now);
      const isAfterFirstShow = now > starts[0] + duration;
      if (label) {
        if (isTonight) label.textContent = `TONIGHT AT ${showTime(next)}`;
        else if (isAfterFirstShow) label.textContent = `NEXT SHOW — ${showLabel(next)}`;
        else label.textContent = 'SHOW STARTS IN';
      }
      const remaining = next - now;
      el.classList.toggle('is-urgent', remaining <= 48 * 60 * 60 * 1000);
      setTime(el, countdownValue(remaining));
      return true;
    };

    const update = () => {
      const now = Date.now();
      countdowns.forEach(el => {
        if (!el.isConnected) return;
        const remaining = Date.parse(el.dataset.countdownUntil) - now;
        if (remaining <= 0) {
          el.classList.remove('is-urgent');
          const showDates = (el.dataset.showDates || '').split('|').filter(Boolean);
          if (showDates.length && updateShowCountdown(el, now, showDates)) return;
          if (el.dataset.showEnded === 'true') {
            el.classList.add('is-ended');
            const label = el.querySelector('.early-bird-label');
            const output = el.querySelector('.early-bird-time');
            if (label) label.textContent = el.dataset.postExpiryLabel || 'EARLY BIRD ENDED';
            if (output) output.hidden = true;
          } else {
            el.remove();
          }
          return;
        }
        el.classList.remove('is-early-bird-ended', 'is-live');
        el.classList.toggle('is-urgent', remaining <= 48 * 60 * 60 * 1000);
        setTime(el, countdownValue(remaining));
      });
    };

    update();
    const timer = window.setInterval(() => {
      update();
      if (!document.querySelector('[data-countdown-until]')) window.clearInterval(timer);
    }, 30000);
  }

  function dateRangeLabel(ev) {
    if (!ev.dateEnd) return `${dayNum(ev.dateStart)} ${monthShort(ev.dateStart)}`.toUpperCase();
    return `${String(dayNum(ev.dateStart)).padStart(2, '0')}–${String(dayNum(ev.dateEnd)).padStart(2, '0')} ${monthShort(ev.dateStart)}`.toUpperCase();
  }

  function placeholderDateLabel(ev) {
    if (!ev.dateEnd) return `${dayNum(ev.dateStart)} ${monthShort(ev.dateStart)} ${yearOf(ev.dateStart)}`;
    return `${String(dayNum(ev.dateStart)).padStart(2, '0')}–${String(dayNum(ev.dateEnd)).padStart(2, '0')} ${monthShort(ev.dateStart)} ${yearOf(ev.dateStart)}`;
  }

  function longDateRangeLabel(ev) {
    if (!ev.dateEnd) return `${weekdayShort(ev.dateStart)}, ${dayNum(ev.dateStart)} ${monthShort(ev.dateStart)}`;
    return `${weekdayShort(ev.dateStart)}, ${dayNum(ev.dateStart)} – ${weekdayShort(ev.dateEnd)}, ${dayNum(ev.dateEnd)} ${monthShort(ev.dateEnd)}`;
  }

  function titleWithArtist(ev, artistClass) {
    if (!ev.artist) return escapeHtml(ev.title);
    const sep = ev.piArtistSeparator || ' — ';
    return `${escapeHtml(ev.title)}${escapeHtml(sep)}<span class="${artistClass}">${escapeHtml(ev.artist)}</span>`;
  }

  function fullTitle(ev) {
    let t = ev.title;
    if (ev.locationTag) t += ` — ${ev.locationTag}`;
    return t;
  }

  // ---- CTA builders ----------------------------------------------------

  const DEFAULT_CTA_LABELS = { book: 'Book Tickets ↗', rsvp: 'RSVP ↗', info: 'Info ↗' };
  function ctaLabel(ev) { return ev.ctaLabel || DEFAULT_CTA_LABELS[ev.ctaType] || ''; }
  function ctaUrl(ev) { return ev.infoUrl || ev.ticketUrl || ''; }
  function bookingIsActive(ev) { return !['sold-out', 'cancelled'].includes(ev.ticketStatus); }

  function ctaWoCard(ev) {
    if (ev.ticketStatus === 'sold-out') return '<span class="pi-status is-sold-out">Sold Out</span>';
    if (ev.ticketStatus === 'cancelled') return '<span class="pi-status is-cancelled">Cancelled</span>';
    switch (ev.ctaType) {
      case 'book':
      case 'rsvp':
      case 'info':
        return `<a href="${ctaUrl(ev)}" target="_blank" rel="noopener" class="wo-card-link">${escapeHtml(ctaLabel(ev))}</a>`;
      case 'free':
        return `<span class="pi-status">Free Entry</span>`;
      case 'door':
        return `<span class="pi-status">${escapeHtml(ctaLabel(ev))}</span>`;
      case 'occupied':
        return `<span class="pi-status pi-status-occupied">Occupied</span>`;
      default:
        return `<span class="pi-status">Details Soon</span>`;
    }
  }

  function ctaPiLink(ev) {
    if (ev.ticketStatus === 'sold-out') return '<span class="pi-status is-sold-out">Sold Out</span>';
    if (ev.ticketStatus === 'cancelled') return '<span class="pi-status is-cancelled">Cancelled</span>';
    switch (ev.ctaType) {
      case 'book':
      case 'rsvp':
      case 'info':
        return `<a href="${ctaUrl(ev)}" target="_blank" rel="noopener" class="pi-link">${escapeHtml(ctaLabel(ev))}</a>`;
      case 'free':
        return `<span class="pi-status">Free Entry</span>`;
      case 'door':
        return `<span class="pi-status">${escapeHtml(ctaLabel(ev))}</span>`;
      case 'occupied':
        return `<span class="pi-status pi-status-occupied">Occupied</span>`;
      default:
        return `<span class="pi-status">Details Soon</span>`;
    }
  }

  function ctaRunStatus(ev) {
    if (ev.ticketStatus === 'sold-out') return '<span class="run-status is-sold-out">Sold Out</span>';
    if (ev.ticketStatus === 'cancelled') return '<span class="run-status is-cancelled">Cancelled</span>';
    switch (ev.ctaType) {
      case 'book':
      case 'rsvp':
      case 'info':
        return `<a href="${ctaUrl(ev)}" target="_blank" rel="noopener" class="run-status is-link">${escapeHtml(ctaLabel(ev))}</a>`;
      case 'free':
        return `<span class="run-status is-details">Free Entry</span>`;
      case 'door':
        return `<span class="run-status is-details">${escapeHtml(ctaLabel(ev))}</span>`;
      case 'occupied':
        return `<span class="run-status is-occupied">Occupied</span>`;
      default:
        return `<span class="run-status is-details">Details Soon</span>`;
    }
  }

  function eventDetailHtml(ev, variant) {
    const rows = [];
    if (ev.price) rows.push(`<div><dt>Tickets</dt><dd>${escapeHtml(ev.price)}</dd></div>`);
    if (ev.offer) rows.push(`<div><dt>Limited offer</dt><dd>${escapeHtml(ev.offer)}</dd></div>`);
    if (ev.schedule && ev.schedule.length) rows.push(`<div><dt>Running order</dt><dd>${ev.schedule.map(escapeHtml).join('<br>')}</dd></div>`);
    if (ev.lineup && ev.lineup.length) rows.push(`<div><dt>Line-up</dt><dd>${ev.lineup.map(escapeHtml).join('<br>')}</dd></div>`);
    if (ev.admission) rows.push(`<div><dt>Admission</dt><dd>${escapeHtml(ev.admission)}</dd></div>`);
    const copy = ev.detailDescription || ev.description;
    if (!rows.length && !copy && !ev.pageUrl) return '';
    return `<details class="event-detail is-${variant}">
      <summary>Event details</summary>
      ${copy ? `<p>${copy}</p>` : ''}
      ${rows.length ? `<dl>${rows.join('')}</dl>` : ''}
      ${ev.pageUrl ? `<a class="event-page-link" href="${ev.pageUrl}">Full event page →</a>` : ''}
    </details>`;
  }

  // ---- What's On card ----------------------------------------------------

  function renderWoCard(ev, isUpcoming) {
    const monthAttr = `${monthLong(ev.dateStart)} ${yearOf(ev.dateStart)}`;
    const classes = ['wo-card'];
    if (isUpcoming) classes.push('is-upcoming');
    if (ev.isFeature) classes.push('wo-card-feature');
    const statusLabels = { 'selling-fast': 'Selling Fast', 'sold-out': 'Sold Out', door: 'Door Tickets', cancelled: 'Cancelled' };
    const badgeLabel = statusLabels[ev.ticketStatus] || (ev.ctaType === 'occupied' ? 'Occupied' : 'Upcoming');
    const badgeHtml = isUpcoming ? `<span class="wo-card-badge">${badgeLabel}</span>` : '';

    let photo;
    if (ev.poster || ev.video) {
      const preserveClass = ev.preservePoster ? ' is-contain' : '';
      const posterImage = ev.video
        ? motionPosterHtml(ev, `${fullTitle(ev)} poster`)
        : `<img src="assets/images/${ev.poster}" alt="${escapeHtml(fullTitle(ev))} poster">`;
      const linkedPoster = ctaUrl(ev) && bookingIsActive(ev) && ['book', 'rsvp', 'info'].includes(ev.ctaType)
        ? `<a href="${ctaUrl(ev)}" target="_blank" rel="noopener" class="wo-card-poster-link" aria-label="${escapeHtml(ctaLabel(ev))} for ${escapeHtml(fullTitle(ev))}">${posterImage}</a>`
        : posterImage;
      photo = `<div class="wo-card-photo${preserveClass}">${badgeHtml}${linkedPoster}</div>`;
    } else {
      const sepText = ev.piArtistSeparator || ' — ';
      const subLine = ev.artist ? `<span class="wo-placeholder-sub">${escapeHtml(sepText)}${escapeHtml(ev.artist)}</span>` : '';
      photo = `<div class="wo-card-photo wo-placeholder">${badgeHtml}
          <div class="wo-placeholder-text">
            <span class="wo-placeholder-date">${escapeHtml(placeholderDateLabel(ev))}</span>
            <span class="wo-placeholder-title">${escapeHtml(ev.title)}</span>
            ${subLine}
            ${ev.genres && ev.genres.length ? `<span class="wo-placeholder-cat">${escapeHtml(ev.genres.join(' / '))}</span>` : ''}
          </div>
        </div>`;
    }

    const dateStr = longDateRangeLabel(ev);
    const t = primaryTime(ev);
    let dateLine = dateStr;
    if (ev.doors && ev.music) {
      dateLine += ` · Doors ${fmt12(ev.doors)}, Music ${fmt12(ev.music)}`;
    } else if (t) {
      dateLine += ` · ${fmt12(t)}`;
    }
    if (ev.status === 'free') dateLine += ' · Free Entry';

    const series = ev.series ? `<span class="wo-card-series">${escapeHtml(ev.series)}</span>` : '';
    const badge = ev.badge ? `<span class="wo-card-artist-credit">${escapeHtml(ev.badge)}</span>` : '';
    const desc = autoDescription(ev);
    const note = ev.note ? ` ${escapeHtml(ev.note)}` : '';
    const lineup = lineupLine(ev);
    const bodyPara = desc ? `<p>${desc}${note}${lineup}</p>` : (note || lineup ? `<p>${note}${lineup}</p>` : '');
    const cta = isUpcoming ? ctaWoCard(ev) : '';

    return `<article class="${classes.join(' ')}" data-month="${monthAttr}">
        ${photo}
        <div class="wo-card-body">
          ${series}
          <span class="wo-card-date">${dateLine}</span>${badge}
          <h4>${escapeHtml(fullTitle(ev))}</h4>
          ${ev.offer ? `<span class="programme-offer">Limited Offer <strong>${escapeHtml(ev.offerPrice || '')}</strong>${ev.offerOriginalPrice ? `<span class="programme-offer-was">Was <s>${escapeHtml(ev.offerOriginalPrice)}</s></span>` : ''} — Entry + selected drink</span>` : ''}
          ${isUpcoming ? earlyBirdCountdown(ev, 'card') : ''}
          ${bodyPara}
          ${eventDetailHtml(ev, 'card')}
          ${cta}
        </div>
      </article>`;
  }

  function renderWoStack(events, isUpcoming) {
    const front = events.find(ev => ev.stackPosition === 'front') || events[0];
    const back = events.find(ev => ev !== front) || events[1];
    const monthAttr = `${monthLong(front.dateStart)} ${yearOf(front.dateStart)}`;
    const classes = ['wo-card', 'wo-card-stack'];
    if (isUpcoming) classes.push('is-upcoming');
    const eventPoster = (ev, position) => {
      const media = ctaUrl(ev) && ['book', 'rsvp', 'info'].includes(ev.ctaType)
        ? `<a href="${ctaUrl(ev)}" target="_blank" rel="noopener" class="wo-card-poster-link" aria-label="${escapeHtml(ctaLabel(ev))} for ${escapeHtml(fullTitle(ev))}"><img src="assets/images/${ev.poster}" alt="${escapeHtml(fullTitle(ev))} poster"></a>`
        : `<img src="assets/images/${ev.poster}" alt="${escapeHtml(fullTitle(ev))} poster">`;
      return `<figure class="wo-stack-panel is-${position}">
        ${media}
        <figcaption><strong>${escapeHtml(fullTitle(ev))}</strong><span>${escapeHtml(fmt12(primaryTime(ev)))}${ev.timeEnd ? `–${escapeHtml(fmt12(ev.timeEnd))}` : ''}</span></figcaption>
      </figure>`;
    };
    const first = [...events].sort((a, b) => (primaryTime(a) || '').localeCompare(primaryTime(b) || ''))[0];
    const endingOrder = [...events].sort((a, b) => (a.timeEnd || primaryTime(a) || '').localeCompare(b.timeEnd || primaryTime(b) || ''));
    const last = endingOrder[endingOrder.length - 1];
    const timeRange = `${fmt12(primaryTime(first))}–${fmt12(last.timeEnd || primaryTime(last))}`;

    return `<article class="${classes.join(' ')}" data-month="${monthAttr}" tabindex="0" aria-expanded="false" aria-label="14 November double bill. Hover, or press Enter or Space, to unfold both posters.">
      <div class="wo-card-stack-stage">
        <span class="wo-card-badge">Double Bill</span>
        ${eventPoster(back, 'back')}
        ${eventPoster(front, 'front')}
        <span class="wo-stack-hint">Hover / tap to unfold</span>
      </div>
      <div class="wo-card-body">
        <span class="wo-card-date">${escapeHtml(longDateRangeLabel(front))} · ${escapeHtml(timeRange)}</span>
        <h4>Shanghai Jazz / P.D.B.H.</h4>
        <p><strong>7–9PM</strong> — P.D.B.H. live jazz fusion.<br><strong>9–11PM</strong> — Shanghai Jazz: Chinese melodies and jazz spirit.</p>
        <span class="pi-status">P.D.B.H. · Free Entry</span>
        ${ctaWoCard(front)}
      </div>
    </article>`;
  }

  function renderWoProgramme(events, today) {
    const renderedStacks = new Set();
    return events.map(ev => {
      const isUpcoming = ev.dateEnd ? ev.dateEnd >= today : ev.dateStart >= today;
      if (!ev.stackGroup) return renderWoCard(ev, isUpcoming);
      if (renderedStacks.has(ev.stackGroup)) return '';
      renderedStacks.add(ev.stackGroup);
      return renderWoStack(events.filter(item => item.stackGroup === ev.stackGroup), isUpcoming);
    }).join('\n');
  }

  function initWoCardStacks() {
    const cards = Array.from(document.querySelectorAll('.wo-card-stack'));
    if (!cards.length) return;
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)');

    const setExpanded = (card, expanded, pinned) => {
      card.classList.toggle('is-expanded', expanded);
      card.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      if (typeof pinned === 'boolean') card.dataset.stackPinned = pinned ? 'true' : 'false';
    };

    cards.forEach(card => {
      card.dataset.stackPinned = 'false';

      card.addEventListener('pointerenter', () => {
        if (canHover.matches) setExpanded(card, true);
      });

      card.addEventListener('pointerleave', () => {
        if (canHover.matches && card.dataset.stackPinned !== 'true') setExpanded(card, false);
      });

      card.addEventListener('click', event => {
        if (event.target.closest('a, button')) return;
        const pinned = card.dataset.stackPinned !== 'true';
        setExpanded(card, pinned, pinned);
      });

      card.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          const pinned = card.dataset.stackPinned !== 'true';
          setExpanded(card, pinned, pinned);
        } else if (event.key === 'Escape') {
          setExpanded(card, false, false);
          card.blur();
        }
      });
    });

    document.addEventListener('click', event => {
      cards.forEach(card => {
        if (!card.contains(event.target)) setExpanded(card, false, false);
      });
    });
  }

  // ---- Programme Index list-item -----------------------------------------

  function renderPiItem(ev, isUpcoming) {
    const classes = [];
    if (isUpcoming) classes.push('pi-upcoming');
    if (ev.ctaType === 'occupied') classes.push('pi-occupied');
    const dateLabel = dateRangeLabel(ev);
    const title = titleWithArtist(ev, 'pi-artist') + (ev.locationTag ? ` — ${escapeHtml(ev.locationTag)}` : '');
    return `<li class="${classes.join(' ')}"><span class="pi-date">${dateLabel}</span><span class="pi-title">${title}</span><span class="pi-meta">${escapeHtml(metaLine(ev).toUpperCase())}</span> ${isUpcoming ? ctaPiLink(ev) : ''}</li>`;
  }

  // ---- events.html running-order item ------------------------------------

  function renderRunItem(ev) {
    const day = ev.dateEnd ? `${String(dayNum(ev.dateStart)).padStart(2, '0')}–${String(dayNum(ev.dateEnd)).padStart(2, '0')}` : String(dayNum(ev.dateStart)).padStart(2, '0');
    const title = titleWithArtist(ev, 'run-artist') + (ev.locationTag ? ` — ${escapeHtml(ev.locationTag)}` : '');
    return `<li class="run-item">
      <span class="run-date"><span class="run-date-day">${day}</span><span class="run-date-month">${monthShort(ev.dateStart)}</span></span>
      <span class="run-body"><span class="run-title">${title}</span><span class="run-meta">${escapeHtml(metaLine(ev))}</span>${ev.offer ? `<span class="programme-offer">Limited Offer <strong>${escapeHtml(ev.offerPrice || '')}</strong>${ev.offerOriginalPrice ? `<span class="programme-offer-was">Was <s>${escapeHtml(ev.offerOriginalPrice)}</s></span>` : ''} — Entry + selected drink</span>` : ''}${earlyBirdCountdown(ev, 'run')}${eventDetailHtml(ev, 'run')}</span>
      ${ctaRunStatus(ev)}
    </li>`;
  }

  // ---- Upcoming Sessions sidebar item -------------------------------------

  function renderUpcomingSessionItem(ev) {
    let label = ev.title;
    if (ev.artist) label += ` — ${ev.artist}`;
    if (ev.locationTag) label += ` — ${ev.locationTag}`;
    if (ev.ctaType === 'occupied') label += ' — Private Booking';
    return `<li><span>${escapeHtml(label)}</span><span class="event-date">${escapeHtml(longDateRangeLabel(ev))}</span></li>`;
  }

  // ---- Hero -----------------------------------------------------------

  function renderProgrammeIntro(ev) {
    const intro = document.getElementById('programme-intro');
    if (!intro) return;
    if (!ev) {
      intro.remove();
      return;
    }

    const poster = intro.querySelector('[data-intro-poster]');
    const title = intro.querySelector('[data-intro-title]');
    const date = intro.querySelector('[data-intro-date]');
    const end = ev.dateEnd || ev.dateStart;
    const day = String(dayNum(ev.dateStart)).padStart(2, '0');
    const endDay = String(dayNum(end)).padStart(2, '0');
    if (poster) {
      poster.src = `assets/images/${ev.poster || 'posters/coffee-rave-24-may.jpg'}`;
      poster.alt = ev.poster ? `${fullTitle(ev)} poster` : 'Acidity programme artwork';
    }
    if (title) title.textContent = fullTitle(ev);
    const issueDate = intro.querySelector('[data-intro-issue-date]');
    if (issueDate) issueDate.textContent = `${monthShort(ev.dateStart)} ${yearOf(ev.dateStart)}`.toUpperCase();
    if (date) date.textContent = (ev.dateEnd && monthShort(ev.dateStart) !== monthShort(end)
      ? `${day} ${monthShort(ev.dateStart)} – ${endDay} ${monthShort(end)} ${yearOf(end)}`
      : `${day}${ev.dateEnd ? '–' + endDay : ''} ${monthShort(end)} ${yearOf(end)}`).toUpperCase();
  }

  function renderHero(ev, featureEv, extraEv) {
    const root = document.getElementById('hero-feature-root');
    if (!root || !ev) return;

    const slideHtml = (item, index, isFeature) => {
      const posterSrc = item.poster ? `assets/images/${item.poster}` : 'assets/images/posters/coffee-rave-24-may.jpg';
      const artistInTitle = item.artist && item.title.toLowerCase().includes(item.artist.toLowerCase());   
      const titleHtml = item.artist && !item.heroTitleOnly && !artistInTitle ? `${escapeHtml(item.title)}<br>${escapeHtml(item.artist)}` : escapeHtml(item.title);
      const genreLine = (item.genres || []).join(' / ');
      const desc = item.heroDescription
        ? item.heroDescription
        : item.description
          ? item.description.replace(/<\/?strong[^>]*>/g, '')
          : (genreLine ? `${genreLine} — live at Acidity.` : 'Details to follow soon.');
      const dateLabel = item.dateEnd
        ? `${weekdayShort(item.dateStart)} ${dayNum(item.dateStart)} – ${weekdayShort(item.dateEnd)} ${dayNum(item.dateEnd)} ${monthShort(item.dateEnd)}`
        : `${weekdayShort(item.dateStart)} ${dayNum(item.dateStart)} ${monthShort(item.dateStart)}`;
      const metaParts = [dateLabel];
      if (item.doors) metaParts.push(`Doors ${fmt12(item.doors)}`);
      else if (item.music) metaParts.push(fmt12(item.music));
      if (genreLine) metaParts.push(genreLine);

      let statusLabel = isFeature ? 'Feature Programme' : 'Ticketed';
      if (!isFeature && item.status === 'free') statusLabel = 'Free Entry';
      else if (!isFeature && item.ctaType === 'info') statusLabel = 'Info on Instagram';
      else if (!isFeature && item.status === 'details-soon') statusLabel = 'Details Soon';
      else if (!isFeature && item.status === 'occupied') statusLabel = 'Occupied';

      let primaryCta;
      if (['book', 'rsvp', 'info'].includes(item.ctaType)) primaryCta = `<a href="${ctaUrl(item)}" target="_blank" rel="noopener" class="btn btn-primary">${escapeHtml(ctaLabel(item))}</a>`;
      else if (item.ctaType === 'free') primaryCta = `<span class="btn btn-outline" style="cursor:default;">Free Entry</span>`;
      else if (item.ctaType === 'door') primaryCta = `<span class="btn btn-outline" style="cursor:default;">${escapeHtml(ctaLabel(item))}</span>`;
      else primaryCta = `<span class="btn btn-outline" style="cursor:default;">Details Soon</span>`;

      const fileTag = item.fileNumber ? ` · ${item.fileNumber}` : '';
      const motionMedia = item.video ? motionPosterHtml(item, `${fullTitle(item)} poster`) : '';
      const media = item.video
        ? ctaUrl(item) && ['book', 'rsvp', 'info'].includes(item.ctaType)
          ? `<a href="${ctaUrl(item)}" target="_blank" rel="noopener" class="hero-poster-link" aria-label="${escapeHtml(ctaLabel(item))} for ${escapeHtml(fullTitle(item))}">${motionMedia}</a>`
          : motionMedia
        : ctaUrl(item) && bookingIsActive(item) && ['book', 'rsvp', 'info'].includes(item.ctaType)
          ? `<a href="${ctaUrl(item)}" target="_blank" rel="noopener" class="hero-poster-link" aria-label="${escapeHtml(ctaLabel(item))} for ${escapeHtml(fullTitle(item))}"><img src="${posterSrc}" alt="${escapeHtml(fullTitle(item))} poster"></a>`
          : `<img src="${posterSrc}" alt="${escapeHtml(fullTitle(item))} poster">`;

      return `<article class="hero-carousel-slide${index === 0 ? ' is-active' : ''}${isFeature ? ' is-feature-slide' : ''}" data-hero-slide="${index}" aria-hidden="${index === 0 ? 'false' : 'true'}">
        <div class="hero-folio" aria-hidden="true"><span>ACD.</span><span>${String(index + 1).padStart(2, '0')}</span></div>
        <div class="hero-feature-media${item.preservePoster || isFeature ? ' is-contain' : ''}">${media}</div>
        <div class="hero-feature-body">
          <div class="hero-eyebrow">${isFeature ? `FEATURE PROGRAMME / ${item.dateEnd ? 'TWO NIGHTS' : 'ONE NIGHT'}` : 'CURRENT PROGRAMME / RICHMOND, MELBOURNE'}</div>
          <p class="hero-lead">${isFeature ? (item.featureLead || 'Live music.<br>After dark.') : 'Coffee by day.<br>Live sound after dark.'}</p>
          <span class="hero-feature-tag">${index === 0 && !isFeature ? `Next Session${fileTag}` : `${String(dayNum(item.dateStart)).padStart(2, '0')} ${monthShort(item.dateStart).toUpperCase()} ${yearOf(item.dateStart)}`}</span>
          <h2 class="hero-feature-title">${titleHtml}</h2>
          <p class="hero-feature-desc">${desc}</p>
          ${earlyBirdCountdown(item, 'hero')}
          <div class="hero-feature-meta">
            ${metaParts.map(m => `<span>${escapeHtml(m)}</span>`).join('\n            ')}
            <span class="hero-feature-status">${statusLabel}</span>
          </div>
          <div class="hero-actions">
            ${primaryCta}
            <a href="${item.isFeature ? `#${escapeHtml(item.id)}` : 'events.html'}" class="btn btn-outline">${item.isFeature ? 'Feature Details' : 'Full Programme'}</a>
          </div>
        </div>
      </article>`;
    };

    const heroItems = [ev, extraEv, featureEv]
      .filter((item, i, arr) => item && arr.findIndex(other => other && other.id === item.id) === i)
      .sort((a, b) => a.dateStart.localeCompare(b.dateStart));
    const slides = heroItems.map((item, index) => slideHtml(item, index, !!item.isFeature));
    root.innerHTML = `${slides.join('\n')}
      ${slides.length > 1 ? `<nav class="hero-carousel-nav" aria-label="Featured programme slides">
        ${slides.map((_, index) => `<button type="button" data-hero-dot="${index}" aria-label="Show slide ${index + 1}" aria-current="${index === 0 ? 'true' : 'false'}"><span>${String(index + 1).padStart(2, '0')}</span></button>`).join('')}
      </nav>` : ''}`;
    initHeroCarousel(root);
  }

  function initHeroCarousel(root) {
    const slides = Array.from(root.querySelectorAll('[data-hero-slide]'));
    const dots = Array.from(root.querySelectorAll('[data-hero-dot]'));
    if (slides.length < 2) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let current = 0;
    let timer = null;
    let touchStartX = 0;

    const syncVideo = () => {
      slides.forEach((slide, index) => {
        const video = slide.querySelector('[data-hero-video]');
        if (!video) return;
        if (index === current && !reducedMotion) video.play().catch(() => {});
        else video.pause();
      });
    };

    const restartProgress = () => {
      root.classList.remove('is-cycling');
      void root.offsetWidth;
      if (!reducedMotion) root.classList.add('is-cycling');
    };

    const show = index => {
      current = (index + slides.length) % slides.length;
      slides.forEach((slide, slideIndex) => {
        const active = slideIndex === current;
        slide.classList.toggle('is-active', active);
        slide.setAttribute('aria-hidden', String(!active));
        if ('inert' in slide) slide.inert = !active;
      });
      dots.forEach((dot, dotIndex) => dot.setAttribute('aria-current', String(dotIndex === current)));
      syncVideo();
      restartProgress();
    };

    const stop = () => {
      if (timer) window.clearInterval(timer);
      timer = null;
      root.classList.add('is-paused');
    };
    const start = () => {
      if (reducedMotion || document.hidden) return;
      stop();
      root.classList.remove('is-paused');
      restartProgress();
      timer = window.setInterval(() => show(current + 1), 6000);
    };

    dots.forEach((dot, index) => dot.addEventListener('click', () => {
      show(index);
      start();
    }));
    root.addEventListener('mouseenter', stop);
    root.addEventListener('mouseleave', start);
    root.addEventListener('focusin', stop);
    root.addEventListener('focusout', event => { if (!root.contains(event.relatedTarget)) start(); });
    root.addEventListener('touchstart', event => { touchStartX = event.changedTouches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', event => {
      const distance = event.changedTouches[0].clientX - touchStartX;
      if (Math.abs(distance) < 45) return;
      show(current + (distance < 0 ? 1 : -1));
      start();
    }, { passive: true });
    document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
    show(0);
    start();
  }

  function addEventStructuredData(events) {
    if (!document.head) return;
    const items = events.map(ev => {
      const time = ev.music || ev.doors;
      const offsetName = time ? new Intl.DateTimeFormat('en', { timeZone: 'Australia/Melbourne', timeZoneName: 'longOffset' })
        .formatToParts(new Date(`${ev.dateStart}T12:00:00Z`)).find(part => part.type === 'timeZoneName').value.replace('GMT', '') : '';
      const item = {
        '@type': 'MusicEvent',
        name: fullTitle(ev),
        url: ev.pageUrl ? `${location.origin}/${ev.pageUrl}` : `${location.origin}/events.html#${ev.id}`,
        startDate: time ? `${ev.dateStart}T${time}:00${offsetName}` : ev.dateStart,
        location: { '@type': 'Place', name: 'Acidity Bar & Coffee', address: { '@type': 'PostalAddress', streetAddress: '3/240 Victoria Street', addressLocality: 'Richmond', addressRegion: 'VIC', postalCode: '3121', addressCountry: 'AU' } },
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        eventStatus: ev.ticketStatus === 'cancelled' ? 'https://schema.org/EventCancelled' : 'https://schema.org/EventScheduled'
      };
      if (ev.dateEnd) item.endDate = ev.dateEnd;
      else if (ev.timeEnd) item.endDate = `${ev.dateStart}T${ev.timeEnd}:00${offsetName}`;
      if (ev.artist) item.performer = { '@type': 'MusicGroup', name: ev.artist };
      if (ev.poster) item.image = `${location.origin}/assets/images/${ev.poster}`;
      const description = ev.detailDescription || ev.description || (ev.genres || []).join(', ');
      if (description) item.description = description.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&');
      if (ev.status === 'free') item.isAccessibleForFree = true;
      if (ev.ticketUrl) {
        item.offers = { '@type': 'Offer', url: ev.ticketUrl, priceCurrency: 'AUD', availability: ev.ticketStatus === 'sold-out' ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock' };
        if (ev.status === 'free') item.offers.price = 0;
        else if (ev.earlyBirdPrice) item.offers.price = ev.earlyBirdPrice.replace(/[^0-9.]/g, '');
      }
      return item;
    });
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': items });
    document.head.appendChild(script);
  }

  // ---- Availability calendar data-events ----------------------------------

  function buildCalendarEvents(events) {
    const out = {};
    const addEntry = (iso, entry) => {
      if (!out[iso]) {
        out[iso] = entry;
        return;
      }
      const existing = out[iso];
      out[iso] = {
        type: existing.type === 'feature' || entry.type === 'feature' ? 'feature' : existing.type,
        title: `${existing.title} / ${entry.title}`,
        time: [existing.time, entry.time].filter(Boolean).join(' · '),
        note: [existing.note, entry.note].filter(Boolean).join(' · ')
      };
    };
    events.forEach(ev => {
      const title = fullTitle(ev) + (ev.artist ? ` — ${ev.artist}` : '');
      if (ev.dateEnd) {
        const start = toDateObj(ev.dateStart);
        const end = toDateObj(ev.dateEnd);
        const totalNights = Math.round((end - start) / 86400000) + 1;
        let cursor = new Date(start);
        let night = 1;
        while (cursor <= end) {
          const iso = cursor.toISOString().slice(0, 10);
          addEntry(iso, { type: ev.calType, title: `${title} — Night ${night} of ${totalNights}` });
          cursor.setDate(cursor.getDate() + 1);
          night++;
        }
      } else {
        const entry = { type: ev.calType, title: ev.isPublic ? title : ev.title };
        const t = primaryTime(ev);
        if (t) entry.time = ev.timeEnd ? `${fmt12(t)}–${fmt12(ev.timeEnd)}` : fmt12(t);
        if (ev.admission) entry.note = ev.admission;
        addEntry(ev.dateStart, entry);
      }
    });
    return out;
  }

  // ---- Hydration entry point ----------------------------------------------

  document.addEventListener('DOMContentLoaded', () => {
    if (typeof VENUE_EVENTS === 'undefined') return;
    const { date: today, time: now } = melbourneNow();
    const upcoming = VENUE_EVENTS
      .filter(ev => ev.dateStart >= today || (ev.dateEnd && ev.dateEnd >= today))
      .sort((a, b) => a.dateStart.localeCompare(b.dateStart));
    const upcomingPublic = upcoming.filter(ev => ev.isPublic);
    const spotlightEvents = upcomingPublic.filter(ev => {
      if (ev.ticketStatus === 'cancelled') return false;
      const lastDate = ev.dateEnd || ev.dateStart;
      return lastDate > today || (lastDate === today && (!ev.timeEnd || now < ev.timeEnd));
    });
    const nextProgramme = spotlightEvents[0];
    const programmePublic = VENUE_EVENTS
      .filter(ev => ev.isPublic)
      .sort((a, b) => a.dateStart.localeCompare(b.dateStart));
    addEventStructuredData(upcomingPublic);

    // Homepage "Upcoming Programme" feature card — auto-selects the next
    // upcoming ticketed or RSVP event with artwork, and hides itself when none remain
    const featureCard = document.querySelector('.performer-feature');
    if (featureCard && featureCard.hasAttribute('data-auto-feature')) {
      const pick = spotlightEvents.find(ev => ev !== nextProgramme && ev.poster && ev.ticketUrl && ['book', 'rsvp'].includes(ev.ctaType));
      if (!pick) {
        featureCard.hidden = true;
      } else {
        const when = `${weekdayShort(pick.dateStart)} ${dayNum(pick.dateStart)} ${monthLong(pick.dateStart)}`;
        const t = primaryTime(pick);
        const who = pick.artist ? escapeHtml(pick.artist) + ' — ' : '';
        featureCard.querySelector('img').src = `assets/images/${pick.poster}`;
        featureCard.querySelector('img').alt = `${fullTitle(pick)} poster artwork`;
        featureCard.querySelector('h4').textContent = fullTitle(pick);
        featureCard.querySelector('p').innerHTML = `${who}${escapeHtml(when)}${t ? ', ' + escapeHtml(fmt12(t)) : ''}. <a href="${pick.ticketUrl}" target="_blank" rel="noopener">${escapeHtml(ctaLabel(pick))}</a>`;
        featureCard.hidden = false;
      }
    }

    // The entry cover and first hero slide share the next public programme.
    renderProgrammeIntro(nextProgramme);
    renderHero(
      nextProgramme,
      spotlightEvents.find(ev => ev.isFeature),
      spotlightEvents.find(ev => ev.id === 'christmas-jazz-medley-20-dec')
    );

    // What's On — append generated cards after the wo-anchor marker
    const woAnchor = document.getElementById('wo-anchor-upcoming');
    if (woAnchor) {
      woAnchor.insertAdjacentHTML('afterend', renderWoProgramme(programmePublic, today));
      initWoCardStacks();
    }

    // Programme Index — group by month, insert after pi-anchor
    const piAnchor = document.getElementById('pi-anchor-upcoming');
    if (piAnchor) {
      let html = '';
      let lastMonth = null;
      programmePublic.forEach(ev => {
        const m = monthLong(ev.dateStart);
        if (m !== lastMonth) {
          html += `<li class="pi-month">${m}</li>`;
          lastMonth = m;
        }
        html += renderPiItem(ev, ev.dateEnd ? ev.dateEnd >= today : ev.dateStart >= today);
      });
      piAnchor.insertAdjacentHTML('afterend', html);
    }

    // Upcoming Sessions sidebar — full future list
    const sessionsList = document.getElementById('upcoming-sessions-list');
    if (sessionsList) {
      sessionsList.innerHTML = upcomingPublic.map(renderUpcomingSessionItem).join('\n');
    }

    // Availability calendar — feed data-events before main.js reads it
    const calEl = document.getElementById('availability-cal');
    if (calEl) {
      calEl.dataset.events = JSON.stringify(buildCalendarEvents(upcoming));
    }

    // events.html running order
    const runAnchor = document.getElementById('run-anchor-upcoming');
    if (runAnchor) {
      runAnchor.insertAdjacentHTML('afterend', upcomingPublic.map(renderRunItem).join('\n'));
    }

    initEarlyBirdCountdowns();
  });
})();
