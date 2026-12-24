/* Ajo screens, sheets and interaction.
 * Plain DOM, no framework: each screen is a function that returns HTML, and one
 * delegated click handler routes every [data-act] control. */
(function (root) {
  'use strict';

  const C = root.AJO_CONFIG;
  const U = root.AjoUtil;
  const I = root.AjoIcons.icon;
  const Art = root.AjoArt;
  const esc = U.esc;
  const naira = U.naira;

  const TABS = ['home', 'circles', 'activity', 'wallet', 'profile'];
  const NAV_ITEMS = [
    ['home', 'Home', 'home'], ['circles', 'Circles', 'users'], ['activity', 'Activity', 'bell'],
    ['wallet', 'Wallet', 'wallet'], ['profile', 'Profile', 'user']
  ];
  const AUTH_SCREENS = ['splash', 'onboarding', 'signup', 'otp', 'name'];
  const CIRCLE_ICONS = { users: 'users', home: 'home', sparkle: 'sparkle', briefcase: 'briefcase' };

  function create(chain, opts) {
    opts = opts || {};
    let host = null;
    let appEl = null;
    let renderQueued = false;
    let renderPending = false;
    let toastTimer = null;
    let themeSetByUs = false;

    const ui = {
      screen: 'splash', params: {}, stack: [],
      onboard: 0,
      auth: { mode: 'phone', phone: '', email: '', otp: '', name: '', sample: true, error: '' },
      form: { name: '', amount: '', size: 8, cycle: 'monthly', code: U.inviteCode(8), error: '' },
      circlesTab: 'active', feedFilter: 'all', unreadBefore: 0,
      sheet: null, afterFunds: null, afterAuth: null,
      joinCode: '', joinError: ''
    };

    /* ================= small view helpers ================= */

    function avatar(name, id, size) {
      const col = U.avatarColors(id || name);
      const user = id === 'me' ? chain.getState().user : null;
      const image = user && user.avatar ? '<img src="' + esc(user.avatar) + '" alt="">' : esc(U.initials(name));
      return '<span class="av av-' + (size || 'md') + '" style="--av-fg:' + col[0] + ';--av-bg:' + col[1] + '" aria-hidden="true">' + image + '</span>';
    }

    function avatarStack(members, max) {
      max = max || 3;
      const shown = members.slice(0, max);
      const more = members.length - shown.length;
      return '<span class="stack">' + shown.map((m) => avatar(m.name, m.id, 'md')).join('') +
        (more > 0 ? '<span class="av av-md av-more">+' + more + '</span>' : '') + '</span>';
    }

    function bubble(name, tone, size) {
      return '<span class="bub bub-' + (tone || 'green') + '">' + I(name, size || 20) + '</span>';
    }

    function progress(pct, label) {
      return '<div class="prog"><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-label="' + esc(label || 'Progress') + '"><i style="width:' + pct + '%"></i></div><span class="pct">' + pct + '%</span></div>';
    }

    function meta(icon, label, value) {
      return '<div class="meta">' + bubble(icon, 'green', 20) + '<div><span class="lbl">' + label + '</span><b>' + value + '</b></div></div>';
    }

    function inviteUrl(code) {
      let base = '';
      try { base = root.location.origin + root.location.pathname; } catch (e) { base = ''; }
      if (!base || base === 'null') base = 'https://ajo.example/';
      return base + '#join-' + code;
    }
    function inviteDisplay(code) { return inviteUrl(code).replace(/^https?:\/\//, ''); }

    function whatsappHref(v) {
      const text = 'Join my Ajo circle "' + v.name + '": ' + naira(v.contribution) + ' ' + v.cycleLabel.toLowerCase() + ', ' + v.size + ' members. ' + inviteUrl(v.code);
      return 'https://wa.me/?text=' + encodeURIComponent(text);
    }

    function payoutDate(v, ts) {
      return v.cycle === 'quick' ? U.fmtTime(ts) : U.fmtDate(ts);
    }
    function orderDate(v, ts) {
      if (v.cycle === 'monthly') return U.fmtMonthYear(ts);
      if (v.cycle === 'weekly') return U.fmtDayMonth(ts);
      return U.fmtTime(ts);
    }

    function greeting() {
      const h = new Date(chain.now()).getHours();
      return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    }

    function wordmark() {
      return '<span class="wordmark" aria-label="Ajo">Aj<span class="wm-o">o</span></span>';
    }

    function demoBanner() {
      return '<button class="demo-banner" data-act="open-sheet" data-sheet="demo" type="button">' + I('flask', 18) + '<span>Demo mode - test funds</span></button>';
    }

    function header(title, o) {
      o = o || {};
      return '<header class="bar-top">' +
        (o.back === false ? '<span class="bt-slot"></span>' : '<button class="icon-btn" data-act="back" aria-label="Go back" type="button">' + I('arrowLeft', 22) + '</button>') +
        '<h1 class="bt-title">' + esc(title) + '</h1>' +
        (o.right || '<span class="bt-slot"></span>') + '</header>';
    }

    function tabbar() {
      const unread = chain.unreadCount();
      return '<nav class="tabbar" aria-label="Main">' + NAV_ITEMS.map((t) => {
        const on = ui.screen === t[0];
        return '<button type="button" class="tab' + (on ? ' on' : '') + '" data-act="tab" data-tab="' + t[0] + '"' + (on ? ' aria-current="page"' : '') + '>' +
          '<span class="tab-i">' + I(t[2], 24) + (t[0] === 'activity' && unread > 0 ? '<i class="badge">' + (unread > 9 ? '9+' : unread) + '</i>' : '') + '</span><span>' + t[1] + '</span></button>';
      }).join('') + '</nav>';
    }

    function sidebar() {
      const unread = chain.unreadCount();
      const current = TABS.indexOf(ui.screen) >= 0 ? ui.screen : (['circle', 'create', 'join', 'confirm'].indexOf(ui.screen) >= 0 ? 'circles' : 'home');
      const user = chain.getState().user;
      return '<aside class="sidebar" aria-label="Ajo navigation"><a class="sb-brand" href="#home" data-act="tab" data-tab="home">' + wordmark() + '<span>Save together</span></a>' +
        '<nav class="sb-nav" aria-label="Main">' + NAV_ITEMS.map((t) => {
          const on = current === t[0];
          return '<button type="button" class="sb-link' + (on ? ' on' : '') + '" data-act="tab" data-tab="' + t[0] + '"' + (on ? ' aria-current="page"' : '') + '>' + I(t[2], 21) + '<span>' + t[1] + '</span>' +
            (t[0] === 'activity' && unread > 0 ? '<i class="sb-badge">' + (unread > 9 ? '9+' : unread) + '</i>' : '') + '</button>';
        }).join('') + '</nav>' +
        '<button type="button" class="sb-account" data-act="tab" data-tab="profile">' + avatar(user.name, 'me', 'md') + '<span><b>' + esc(user.name) + '</b><small>Personal account</small></span>' + I('chevronRight', 18) + '</button>' +
        '<span class="sb-demo">' + I('flask', 16) + ' Demo · test funds</span></aside>';
    }

    function primaryBtn(label, act, o) {
      o = o || {};
      return '<button type="button" class="btn btn-primary' + (o.cls ? ' ' + o.cls : '') + '" data-act="' + act + '"' + (o.id ? ' data-id="' + o.id + '"' : '') + (o.disabled ? ' disabled' : '') + '>' + (o.icon ? I(o.icon, 22) : '') + '<span>' + label + '</span></button>';
    }

    /* ================= circle cards ================= */

    function circleCard(v) {
      let money, bar, foot;
      const pill = '<span class="pill pill-gold">' + naira(v.contribution) + ' per member</span>';
      let flag = '';
      if (v.status === 'active' && v.isMember && !v.userContributed && !v.roundSettled) flag = '<span class="pill pill-warn">Contribution due</span>';
      else if (v.status === 'active' && v.myTurnNext) flag = '<span class="pill pill-green">Your turn next</span>';
      else if (v.status === 'completed') flag = '<span class="pill pill-green">Completed</span>';

      if (v.status === 'forming') {
        const pct = Math.round((v.memberCount / v.size) * 100);
        money = '<div class="cc-money"><div><span class="lbl">Members joined</span><b class="amt">' + v.memberCount + ' of ' + v.size + '</b></div><div class="r"><span class="lbl">Pot size</span><b class="amt muted">' + naira(v.pot) + '</b></div></div>';
        bar = progress(pct, 'Members joined');
        foot = meta('users', 'Status', 'Waiting for members') + meta('calendar', 'Contribute', v.cycleLabel);
      } else {
        money = '<div class="cc-money"><div><span class="lbl">Saved so far</span><b class="amt">' + naira(v.saved) + '</b></div><div class="r"><span class="lbl">Target</span><b class="amt muted">' + naira(v.target) + '</b></div></div>';
        bar = progress(v.status === 'completed' ? 100 : v.progress, 'Saved so far');
        foot = (v.status === 'completed'
          ? meta('trophy', 'Status', 'All payouts done')
          : meta('calendar', 'Next payout', payoutDate(v, v.nextPayoutAt))) + meta('users', 'Members', String(v.memberCount));
      }
      return '<article class="card circle-card" role="button" tabindex="0" data-act="open-circle" data-id="' + v.id + '" aria-label="' + esc(v.name) + '">' +
        '<div class="cc-top">' + avatarStack(v.members, 3) +
        '<div class="cc-title"><h3>' + esc(v.name) + '</h3><div class="pills">' + pill + flag + '</div></div>' +
        '<button type="button" class="icon-btn soft" data-act="circle-menu" data-id="' + v.id + '" aria-label="More options for ' + esc(v.name) + '">' + I('dots', 20) + '</button></div>' +
        money + bar + '<div class="cc-meta">' + foot + '</div></article>';
    }

    /* ================= screens: start ================= */

    function splashScreen() {
      return '<div class="splash"><div class="splash-mid">' + Art.mark(84, true) + '<div class="splash-word">Ajo</div><p>' + C.tagline + '</p></div><div class="spinner" role="status" aria-label="Loading"></div></div>';
    }

    const SLIDES = [
      { art: () => Art.onboardSave(), title: 'Save with people you trust', text: 'Create or join a savings circle (Ajo) with friends and family and save together consistently.' },
      { art: () => Art.onboardPaid(), title: 'Get paid on your turn', text: "It's your turn to receive the pot! Track your payout date and get paid automatically." },
      { art: () => Art.onboardSimple(), title: 'No crypto knowledge needed', text: 'Ajo is simple and safe. No crypto, no jargon, just smart savings with people you know.' }
    ];

    function onboardingScreen() {
      const s = SLIDES[ui.onboard];
      const last = ui.onboard === SLIDES.length - 1;
      return '<div class="screen onboard"><div class="ob-top"><button type="button" class="link-btn" data-act="skip-onboard">Skip</button></div>' +
        '<div class="ob-art">' + s.art() + '</div><h1 class="ob-title">' + s.title + '</h1><p class="ob-text">' + s.text + '</p>' +
        '<div class="dots" aria-hidden="true">' + SLIDES.map((_, i) => '<i class="' + (i === ui.onboard ? 'on' : '') + '"></i>').join('') + '</div>' +
        primaryBtn(last ? 'Get started' : 'Next', 'next-onboard') + '</div>';
    }

    function signupScreen() {
      const a = ui.auth;
      const phone = a.mode === 'phone';
      const field = phone
        ? '<label class="field phone-field" for="f-phone"><span class="cc"><svg width="22" height="15" viewBox="0 0 22 15" aria-hidden="true"><rect width="22" height="15" rx="2.5" fill="#fff" stroke="#D5DED8" stroke-width=".6"/><path d="M2.5 0h4.8v15H2.5A2.5 2.5 0 0 1 0 12.5v-10A2.5 2.5 0 0 1 2.5 0z" fill="#0B7A4B"/><path d="M14.7 0h4.8A2.5 2.5 0 0 1 22 2.5v10a2.5 2.5 0 0 1-2.5 2.5h-4.8z" fill="#0B7A4B"/></svg>+234</span><span class="vsep"></span>' + I('phone', 20) +
          '<input id="f-phone" data-field="phone" data-enter="signup-continue" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="801 234 5678" value="' + esc(a.phone) + '" aria-describedby="auth-err"></label>'
        : '<label class="field" for="f-email">' + I('mail', 20) +
          '<input id="f-email" data-field="email" data-enter="signup-continue" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" value="' + esc(a.email) + '" aria-describedby="auth-err"></label>';
      return '<div class="screen auth"><div class="auth-logo">' + wordmark() + '</div>' +
        '<h1 class="auth-h">Welcome to Ajo <span aria-hidden="true">💚</span></h1><p class="muted center">' + C.tagline + '</p>' +
        '<h2 class="auth-sub">' + (phone ? 'Sign up with your phone number' : 'Sign up with your email') + '</h2>' +
        '<p class="muted small">We’ll send you a code to verify your ' + (phone ? 'number' : 'email') + '.</p>' + field +
        '<p class="err" id="auth-err" role="alert">' + esc(a.error) + '</p>' +
        '<div class="note">' + I('shieldCheck', 28) + '<div><b>Your ' + (phone ? 'number' : 'email') + ' is safe with us.</b><span>We’ll never share it.</span></div></div>' +
        '<div class="or"><span>OR</span></div>' +
        '<button type="button" class="btn btn-outline" data-act="signup-mode">' + I(phone ? 'mail' : 'phone', 22) + '<span>' + (phone ? 'Continue with email' : 'Continue with phone number') + '</span></button>' +
        primaryBtn('Continue', 'signup-continue', { cls: 'mt' }) +
        '<p class="terms">By continuing, you agree to Ajo’s <button type="button" class="link-btn" data-act="open-sheet" data-sheet="terms">Terms of Service</button> and <button type="button" class="link-btn" data-act="open-sheet" data-sheet="terms">Privacy Policy</button>.</p></div>';
    }

    function otpScreen() {
      const a = ui.auth;
      const dest = a.mode === 'phone' ? '+234 ' + esc(a.phone) : esc(a.email);
      return '<div class="screen auth">' + header('Verify', { right: '<span class="bt-slot"></span>' }) +
        '<div class="pad"><h2 class="auth-sub left">Enter the 6-digit code</h2><p class="muted">We sent it to ' + dest + '.</p>' +
        '<label class="field otp" for="f-otp"><input id="f-otp" data-field="otp" data-enter="otp-verify" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="------" value="' + esc(a.otp) + '" aria-label="Verification code"></label>' +
        '<p class="err" id="auth-err" role="alert">' + esc(a.error) + '</p>' +
        '<div class="note">' + I('flask', 26) + '<div><b>Demo mode: any 6 digits work.</b><span><button type="button" class="link-btn" data-act="otp-fill">Fill 123456</button> to continue quickly.</span></div></div>' +
        primaryBtn('Verify', 'otp-verify', { cls: 'mt' }) +
        '<p class="center small muted mt">Didn’t get it? <button type="button" class="link-btn" data-act="otp-resend">Send a new code</button></p></div></div>';
    }

    function nameScreen() {
      const a = ui.auth;
      return '<div class="screen auth">' + header('Almost there') +
        '<div class="pad"><h2 class="auth-sub left">What should we call you?</h2><p class="muted">Your circle members will see this name.</p>' +
        '<label class="field" for="f-name">' + I('user', 20) + '<input id="f-name" data-field="auth-name" data-enter="finish-name" type="text" autocomplete="name" maxlength="40" placeholder="e.g. Tunde Adewale" value="' + esc(a.name) + '"></label>' +
        '<p class="err" id="auth-err" role="alert">' + esc(a.error) + '</p>' +
        '<label class="switch-row"><span><b>Start with sample circles</b><small>Pre-filled circles so you can explore right away. Reset anytime in Demo tools.</small></span>' +
        '<input type="checkbox" role="switch" id="f-sample" data-field="sample"' + (a.sample ? ' checked' : '') + '><i class="sw" aria-hidden="true"></i></label>' +
        primaryBtn('Finish setup', 'finish-name', { cls: 'mt' }) + '</div></div>';
    }

    /* ================= screens: tabs ================= */

    function dueBanner(views) {
      const due = views.filter((v) => v.status === 'active' && v.isMember && !v.userContributed && !v.roundSettled);
      if (!due.length) return '';
      const total = due.reduce((s, v) => s + v.contribution, 0);
      return '<button type="button" class="due-banner" data-act="open-circle" data-id="' + due[0].id + '">' + bubble('calendarCheck', 'gold', 20) +
        '<span><b>' + due.length + (due.length === 1 ? ' contribution' : ' contributions') + ' due</b><small>' + naira(total) + ' across your circles</small></span>' + I('chevronRight', 20) + '</button>';
    }

    function homeScreen() {
      const st = chain.getState();
      const all = chain.myCircleViews();
      const live = all.filter((v) => v.status !== 'completed');
      const shown = live.slice(0, 3);
      const cards = shown.length
        ? shown.map(circleCard).join('')
        : '<div class="card empty">' + Art.empty('he') + '<h3>Start your first circle</h3><p class="muted">Invite people you trust, agree an amount, and take turns receiving the pot.</p></div>';
      return '<div class="screen screen-home">' + demoBanner() +
        '<div class="home-top">' + wordmark() +
        '<button type="button" class="icon-btn ring" data-act="tab" data-tab="activity" aria-label="Notifications' + (chain.unreadCount() ? ', ' + chain.unreadCount() + ' unread' : '') + '">' + I('bell', 22) + (chain.unreadCount() ? '<i class="dot"></i>' : '') + '</button></div>' +
        '<section class="hero"><div><p class="hello">' + greeting() + ', ' + esc(U.firstName(st.user.name)) + ' <span aria-hidden="true">👋</span></p>' +
        '<p class="lbl big">Total saved</p><p class="total">' + naira(chain.totalSaved()) + '</p></div><div class="hero-art">' + Art.pot('hp') + '</div></section>' +
        dueBanner(all) +
        '<div class="sec-h"><h2>Your active circles</h2>' + (live.length > 3 || all.length > live.length ? '<button type="button" class="link-btn" data-act="tab" data-tab="circles">View all ' + I('chevronRight', 16) + '</button>' : '') + '</div>' +
        cards + primaryBtn('Start a circle', 'go-create', { icon: 'plusCircle', cls: 'mt' }) + '</div>';
    }

    function circlesScreen() {
      const views = chain.myCircleViews();
      const active = views.filter((v) => v.status !== 'completed');
      const done = views.filter((v) => v.status === 'completed');
      const list = ui.circlesTab === 'active' ? active : done;
      const body = list.length ? list.map(circleCard).join('') :
        '<div class="card empty">' + Art.empty('ce') + '<h3>' + (ui.circlesTab === 'active' ? 'No active circles' : 'Nothing completed yet') + '</h3><p class="muted">' +
        (ui.circlesTab === 'active' ? 'Start a circle or join one with an invite code.' : 'Finished circles and their payouts will show up here.') + '</p></div>';
      return '<div class="screen screen-circles">' + header('Circles', { back: false, right: '<button type="button" class="icon-btn" data-act="go-create" aria-label="Start a circle">' + I('plus', 24) + '</button>' }) +
        '<div class="pad-x"><div class="seg" role="tablist">' +
        '<button type="button" role="tab" aria-selected="' + (ui.circlesTab === 'active') + '" class="' + (ui.circlesTab === 'active' ? 'on' : '') + '" data-act="circles-tab" data-tab="active">Active (' + active.length + ')</button>' +
        '<button type="button" role="tab" aria-selected="' + (ui.circlesTab === 'done') + '" class="' + (ui.circlesTab === 'done' ? 'on' : '') + '" data-act="circles-tab" data-tab="done">Completed (' + done.length + ')</button></div>' +
        body +
        '<div class="card join-card"><h3>Have an invite code?</h3><p class="muted small">Paste the code or the end of your invite link. Want to try it? Use <button type="button" class="link-btn" data-act="try-code">DEMO2026</button>.</p>' +
        '<div class="join-row"><label class="field" for="f-join">' + I('link', 20) + '<input id="f-join" data-field="join-code" data-enter="join-code" type="text" autocapitalize="characters" autocomplete="off" maxlength="12" placeholder="e.g. AB12CD34" value="' + esc(ui.joinCode) + '"></label>' +
        '<button type="button" class="btn btn-primary compact" data-act="join-code">Find</button></div><p class="err" id="join-err" role="alert">' + esc(ui.joinError) + '</p></div></div></div>';
    }

    function feedText(e, c, v) {
      const me = e.memberId === 'me';
      const m = c.members.find((x) => x.id === e.memberId);
      const who = me ? 'You' : (m ? U.firstName(m.name) : 'Someone');
      const left = v && v.due ? v.due - chain.now() : 0;
      switch (e.type) {
        case 'contributed': return { icon: me ? 'checkCircle' : null, tone: 'green', title: who + ' contributed <b class="g">' + naira(e.amount) + '</b>', sub: 'To ' + esc(c.name), av: me ? null : m };
        case 'covered': return { icon: 'shield', tone: 'gold', title: 'Deposit covered ' + (me ? 'your' : esc(who) + '’s') + ' contribution', sub: naira(e.amount) + ' in ' + esc(c.name), av: null };
        case 'defaulted': return { icon: 'alert', tone: 'red', title: (me ? 'You are' : esc(who) + ' is') + ' out of ' + esc(c.name), sub: 'Missed a payment with no deposit left', av: null };
        case 'payout': return me
          ? { icon: 'star', tone: 'gold', title: 'You received a payout', sub: naira(e.amount) + ' from ' + esc(c.name), av: null }
          : { icon: null, tone: 'gold', title: esc(who) + ' received the payout', sub: naira(e.amount) + ' from ' + esc(c.name), av: m };
        case 'payout_soon': return { icon: 'calendar', tone: 'blue', title: left > 0 ? 'Payout in ' + U.relativeFuture(left) : 'Payout settled', sub: 'It’s your turn in ' + esc(c.name), av: null };
        case 'reminder': return { icon: 'bell', tone: 'green', title: 'Contribution reminder', sub: esc(c.name) + (left > 0 ? ' contribution is due in ' + U.relativeFuture(left) : ' round has closed'), av: null };
        case 'member_joined': return { icon: me ? 'userPlus' : null, tone: 'purple', title: (me ? 'You joined' : esc(who) + ' joined'), sub: me ? esc(c.name) : 'Joined ' + esc(c.name), av: me ? null : m };
        case 'circle_created': return { icon: 'shield', tone: 'grey', title: 'Circle created', sub: (me ? 'You created ' : esc(who) + ' created ') + esc(c.name), av: null };
        case 'circle_started': return { icon: 'shuffle', tone: 'green', title: 'Payout order drawn', sub: esc(c.name) + ' is now active', av: null };
        case 'circle_completed': return { icon: 'gift', tone: 'purple', title: 'Circle completed', sub: esc(c.name) + ', deposits returned', av: null };
        default: return { icon: 'info', tone: 'grey', title: 'Update', sub: esc(c.name), av: null };
      }
    }

    function activityScreen() {
      const st = chain.getState();
      const filters = [['all', 'All'], ['updates', 'Updates'], ['contributions', 'Contributions'], ['payouts', 'Payouts']];
      const items = chain.feed(ui.feedFilter);
      const now = chain.now();
      let html = '';
      let last = '';
      items.slice(0, 60).forEach((e) => {
        const c = st.circles[e.circleId];
        const v = chain.circleView(e.circleId);
        const t = feedText(e, c, v);
        const day = U.dayLabel(e.at, now);
        if (day !== last) { html += '<h3 class="day">' + day + '</h3>'; last = day; }
        const isNew = e.at > ui.unreadBefore && e.type !== 'circle_created';
        const lead = t.av ? avatar(t.av.name, t.av.id, 'lg') : (e.memberId === 'me' ? avatar(st.user.name, 'me', 'lg') : bubble(t.icon, t.tone, 22));
        const act = e.type === 'payout' ? 'open-payout' : 'open-circle';
        html += '<button type="button" class="feed-row" data-act="' + act + '" data-id="' + e.circleId + '" data-cycle="' + (e.cycle == null ? '' : e.cycle) + '">' +
          '<span class="fr-dot">' + (isNew ? '<i></i>' : '') + '</span>' + lead +
          '<span class="fr-text"><b>' + t.title + '</b><small>' + t.sub + '</small></span><time>' + (day === 'Today' || day === 'Yesterday' ? U.fmtTime(e.at) : U.fmtShort(e.at).replace(/, \d{4}$/, '')) + '</time>' + I('chevronRight', 18) + '</button>';
      });
      if (!items.length) html = '<div class="card empty"><h3>No activity yet</h3><p class="muted">Contributions, payouts and reminders from your circles will show up here.</p></div>';
      return '<div class="screen screen-activity">' + header('Activity', { back: false }) + '<p class="muted center sub-h">All updates from your circles</p>' +
        '<div class="pad-x"><div class="seg seg4" role="tablist">' + filters.map((f) => '<button type="button" role="tab" aria-selected="' + (ui.feedFilter === f[0]) + '" class="' + (ui.feedFilter === f[0] ? 'on' : '') + '" data-act="filter-feed" data-filter="' + f[0] + '">' + f[1] + '</button>').join('') + '</div>' + html + '</div></div>';
    }

    const TX_ICON = { demo_funds: ['coins', 'gold'], contribution: ['card', 'green'], payout: ['trophy', 'gold'], deposit: ['lock', 'grey'], deposit_refund: ['lock', 'green'] };

    function walletScreen() {
      const st = chain.getState();
      const locked = chain.lockedDeposits();
      const txs = st.txs.slice().reverse().slice(0, 30);
      const list = txs.length ? '<ul class="tx-list">' + txs.map((t) => {
        const ic = TX_ICON[t.type] || ['info', 'grey'];
        return '<li class="tx">' + bubble(ic[0], ic[1], 20) + '<div><b>' + esc(t.label) + '</b><small>' + U.fmtShort(t.at).replace(/, \d{4}$/, '') + ', ' + U.fmtTime(t.at) + '</small></div><span class="' + (t.amount >= 0 ? 'pos' : 'neg') + '">' + (t.amount >= 0 ? '+' : '') + naira(t.amount) + '</span></li>';
      }).join('') + '</ul>' : '<div class="card tx-empty">' + bubble('clock', 'grey', 24) + '<div><b>No transactions yet</b><small>Add demo funds to get started.</small></div></div>';
      return '<div class="screen screen-wallet">' + header('Wallet', { back: false, right: '<button type="button" class="icon-btn ring" data-act="open-sheet" data-sheet="help" aria-label="Help">' + I('help', 22) + '</button>' }) +
        '<div class="pad-x"><section class="wallet-card"><div><p>Ajo Wallet</p><p class="wl">Available balance</p><p class="wb">' + naira(st.wallet.balance) + '</p><span class="chip-demo">' + I('flask', 16) + 'Demo mode</span></div>' + Art.wallet('wl') + '</section>' +
        '<div class="demo-explain">' + bubble('flask', 'green', 28) + '<h2>This is demo mode</h2><p class="muted">You’re using test funds to explore Ajo.<br>No real money is involved.</p></div>' +
        '<div class="note">' + I('shieldCheck', 30) + '<div><b>Test funds only, no real money</b><span>All transactions are simulated. You can’t withdraw or spend this balance.</span></div></div>' +
        (locked > 0 ? '<div class="lock-row">' + I('lock', 18) + '<span>Security deposits held in your circles</span><b>' + naira(locked) + '</b></div>' : '') +
        primaryBtn('Add demo funds', 'demo-funds', { icon: 'wallet', cls: 'mt' }) +
        '<p class="center small muted priv">' + I('lock', 14) + ' Your data is safe and private</p>' +
        '<div class="sec-h"><h2>Recent activity</h2></div>' + list + '</div></div>';
    }

    function gauge(score) {
      const r = 54, circ = 2 * Math.PI * r, off = circ * (1 - score / 100);
      return '<svg class="gauge" viewBox="0 0 130 130" role="img" aria-label="Trust score ' + score + ' out of 100"><circle cx="65" cy="65" r="' + r + '" fill="none" stroke="var(--tint-2)" stroke-width="10"/><circle cx="65" cy="65" r="' + r + '" fill="none" stroke="var(--brand)" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 65 65)"/></svg>';
    }

    function profileScreen() {
      const st = chain.getState();
      const u = st.user;
      const s = chain.stats();
      const hist = chain.contributionHistory(5);
      const rows = hist.length ? hist.map((h) => '<li class="hist">' + bubble('calendarCheck', 'green', 20) + '<div><b>' + esc(h.circleName) + '</b><small>' + U.fmtShort(h.at) + '</small></div><span class="hamt">' + naira(h.amount) + '</span><span class="tag ' + (h.source === 'wallet' ? 'tag-ok' : 'tag-warn') + '">' + (h.source === 'wallet' ? 'On time' : 'Covered') + '</span></li>').join('')
        : '<li class="hist-empty muted">Your contributions will appear here.</li>';
      return '<div class="screen screen-profile">' + header('Profile', { back: false, right: '<button type="button" class="icon-btn ring" data-act="open-sheet" data-sheet="settings" aria-label="Settings">' + I('sliders', 22) + '</button>' }) +
        '<div class="pad-x"><div class="prof-head"><button type="button" class="avatar-picker" data-act="avatar-pick" aria-label="Change profile picture">' + avatar(u.name, 'me', 'xl') + '<span class="avatar-edit" aria-hidden="true">' + I('pencil', 15) + '</span></button>' +
        '<input class="avatar-input" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" data-field="avatar-file" aria-label="Choose profile picture">' +
        '<button type="button" class="ph-details" data-act="open-sheet" data-sheet="edit"><span class="ph-text"><b class="ph-name">' + esc(u.name) + '</b><span class="chip-ok">' + I('checkCircle', 16) + 'Verified</span>' +
        (u.phone ? '<small>+234 ' + esc(u.phone) + '</small>' : '') + (u.email ? '<small>' + esc(u.email) + '</small>' : '') +
        '<small>Member since ' + U.fmtMonthYear(u.joinedAt) + '</small></span>' + I('chevronRight', 20) + '</button></div>' +
        '<section class="card trust"><div class="trust-top"><div><p class="tl">' + I('shieldCheck', 18) + ' Trust score <button type="button" class="icon-btn mini" data-act="open-sheet" data-sheet="trust" aria-label="How the trust score works">' + I('info', 16) + '</button></p>' +
        '<p class="ts"><b>' + s.score + '</b><span>/100</span></p><p class="tlabel">' + s.label + '</p><p class="muted small">' + esc(s.note) + '</p></div>' +
        '<div class="gauge-wrap">' + gauge(s.score) + '<div class="gauge-c">' + I('shieldCheck', 26) + '<b>' + s.score + '</b><small>' + s.label + '</small></div></div></div>' +
        '<div class="stats4"><div>' + I('calendarCheck', 24) + '<b>' + s.onTime + '</b><small>On-time contributions</small></div><div>' + I('clock', 24, 'gold') + '<b>' + s.late + '</b><small>Late contributions</small></div><div>' + I('users', 24) + '<b>' + s.circles + '</b><small>Circles joined</small></div><div>' + I('trophy', 24, 'gold') + '<b>' + s.payouts + '</b><small>Payouts received</small></div></div></section>' +
        '<section class="card"><div class="sec-h in"><div><h2>Contribution history</h2><p class="muted small">Your recent contributions and payment behavior</p></div></div><ul class="hist-list">' + rows + '</ul></section>' +
        '<button type="button" class="rep-banner" data-act="open-sheet" data-sheet="trust">' + I('star', 22) + '<span><b>Good reputation, more opportunities</b><small>High trust scores can help you join premium circles and get chosen faster.</small></span>' + I('chevronRight', 20) + '</button></div></div>';
    }

    /* ================= screens: circle flow ================= */

    function countdownBlock(v) {
      if (v.status !== 'active' || v.due == null) return '';
      const label = v.roundSettled || v.userContributed ? 'Next round opens in' : 'Contribution due in';
      const dueTxt = v.cycle === 'quick' ? U.fmtTime(v.due) : U.fmtDate(v.due);
      return '<section class="card countdown"><div class="cd-l"><p class="lbl">' + label + '</p><div class="cd-grid" data-cd="' + v.due + '" role="timer" aria-live="off">' +
        '<div><b data-u="d">00</b><small>Days</small></div><i>:</i><div><b data-u="h">00</b><small>Hours</small></div><i>:</i><div><b data-u="m">00</b><small>Mins</small></div><i>:</i><div><b data-u="s">00</b><small>Secs</small></div></div></div>' +
        '<div class="cd-r">' + bubble('calendar', 'green', 22) + '<div><span class="lbl">Round ' + v.roundNumber + ' of ' + v.size + ' ends</span><b>' + dueTxt + '</b></div></div></section>';
    }

    function orderList(v) {
      return '<section class="card order"><div class="sec-h in"><div><h2>Payout order</h2><p class="muted small">Members receive the pot in this order. The draw is random and fixed when the circle starts.</p></div></div><ol>' +
        v.order.map((r) => {
          const badge = r.status === 'next' ? '<span class="pill pill-green">Next payout</span>' : r.status === 'paid' ? '<span class="pill pill-mint">' + I('check', 13) + 'Paid</span>' : r.status === 'out' ? '<span class="pill pill-warn">Out</span>' : '';
          return '<li class="po' + (r.status === 'next' ? ' is-next' : '') + '"><span class="po-n">' + r.position + '</span>' + avatar(r.name, r.id, 'md') +
            '<span class="po-who"><span class="po-name">' + esc(r.name) + (r.isMe ? ' <em>(you)</em>' : '') + '</span><time>' + orderDate(v, r.at) + '</time></span><span class="po-end">' + badge + '</span></li>';
        }).join('') + '</ol></section>';
    }

    function formingBlock(v) {
      const slots = [];
      for (let i = 0; i < v.size; i++) {
        const m = v.members[i];
        slots.push(m ? '<li class="slot">' + avatar(m.name, m.id, 'lg') + '<small>' + esc(U.firstName(m.name)) + (m.id === 'me' ? ' (you)' : '') + '</small></li>' : '<li class="slot empty"><span class="av av-lg av-empty">' + I('plus', 18) + '</span><small>Open</small></li>');
      }
      return '<section class="card forming"><div class="sec-h in"><div><h2>Waiting for members</h2><p class="muted small">' + v.memberCount + ' of ' + v.size + ' joined. The circle starts as soon as every seat is filled, then the payout order is drawn.</p></div></div>' +
        '<ul class="slots">' + slots.join('') + '</ul>' + progress(Math.round(v.memberCount / v.size * 100), 'Members joined') + '</section>';
    }

    function inviteBlock(v) {
      return '<section class="card invite"><div class="sec-h in"><div><h2>Invite your people</h2><p class="muted small">Share the link or the code. Each invite can only be used once per person.</p></div></div>' +
        '<div class="link-box"><span>' + I('link', 20) + '</span><code>' + esc(inviteDisplay(v.code)) + '</code><button type="button" class="link-btn" data-act="copy-link" data-code="' + v.code + '">Copy</button></div>' +
        '<a class="btn btn-primary" target="_blank" rel="noopener" href="' + esc(whatsappHref(v)) + '">' + I('whatsapp', 22) + '<span>Share invite link on WhatsApp</span></a>' +
        '<p class="small muted center">Invite code <b class="code">' + esc(v.code) + '</b></p></section>';
    }

    function circleScreen() {
      const v = chain.circleView(ui.params.id);
      if (!v) return '<div class="screen">' + header('Circle') + '<div class="pad"><div class="card empty"><h3>Circle not found</h3><p class="muted">It may have been removed when the demo was reset.</p></div></div></div>';
      const st = chain.getState();
      const canSim = chain.capabilities && chain.capabilities.simulate;
      let cta = '';
      let extra = '';
      if (v.status === 'forming') {
        extra = formingBlock(v) + (v.isMember ? inviteBlock(v) : '') +
          (v.isMember && canSim ? '<button type="button" class="btn btn-outline" data-act="demo-add-member" data-id="' + v.id + '">' + I('userPlus', 22) + '<span>Demo: a friend joins</span></button>' : '');
        if (!v.isMember) cta = primaryBtn('Join circle · ' + naira(chain.depositFor(v.contribution)) + ' deposit', 'join-circle', { id: v.id });
      } else if (v.status === 'active') {
        const me = st.circles[v.id].members.find((m) => m.id === 'me');
        extra = countdownBlock(v) + orderList(v);
        if (me && me.status === 'defaulted') cta = primaryBtn('You’re out of this circle', 'noop', { disabled: true });
        else if (v.roundSettled) cta = primaryBtn('Round complete · next one opens soon', 'noop', { disabled: true, icon: 'check' });
        else if (v.userContributed) cta = primaryBtn('Contributed · waiting for ' + (v.activeMembers - v.paidCount) + ' ' + ((v.activeMembers - v.paidCount) === 1 ? 'member' : 'members'), 'noop', { disabled: true, icon: 'check' });
        else cta = primaryBtn('Contribute ' + naira(v.contribution), 'go-confirm', { id: v.id, icon: 'card' });
      } else {
        extra = '<section class="card done-card">' + bubble('trophy', 'gold', 26) + '<div><h2>Circle completed</h2><p class="muted small">Everyone has received their payout and security deposits were returned.</p></div></section>' + orderList(v);
      }
      const dep = v.isMember && v.status !== 'completed'
        ? '<div class="lock-row">' + I('lock', 18) + '<span>Your security deposit, returned when the circle ends</span><b>' + naira(v.deposit) + '</b></div>' : '';
      return '<div class="screen has-cta">' + header('Circle details', { right: '<button type="button" class="icon-btn" data-act="circle-menu" data-id="' + v.id + '" aria-label="Circle options">' + I('sliders', 22) + '</button>' }) +
        '<div class="pad-x"><div class="cd-head">' + '<span class="big-bub">' + I(CIRCLE_ICONS[v.icon] || 'users', 40) + '</span><div><h2 class="cd-name">' + esc(v.name) + '</h2><p class="muted">' + (esc(v.tagline) || (v.cycleLabel + ' circle')) + (v.tagline ? ' <span aria-hidden="true">💚</span>' : '') + '</p></div></div>' +
        '<div class="stat2"><div>' + bubble('wallet', 'green', 22) + '<span><small>' + v.cycleLabel + ' contribution</small><b>' + naira(v.contribution) + '</b></span></div><div>' + bubble('users', 'green', 22) + '<span><small>Members</small><b>' + v.size + '</b></span></div></div>' +
        extra + dep +
        '<button type="button" class="safe-strip" data-act="open-sheet" data-sheet="safety">' + I('shieldCheck', 30) + '<span><b>Everyone contributes ' + naira(v.contribution) + '</b><small>Contributions are secure and transparent</small></span>' + I('chevronRight', 20) + '</button></div>' +
        '</div>' + (cta ? '<div class="cta-bar">' + cta + '</div>' : '');
    }

    function createScreen() {
      const f = ui.form;
      const cyc = Object.keys(C.cycles).filter((k) => !C.cycles[k].demoOnly || (chain.capabilities && chain.capabilities.simulate));
      const opts = cyc.map((k) => '<button type="button" role="radio" aria-checked="' + (f.cycle === k) + '" class="cyc' + (f.cycle === k ? ' on' : '') + '" data-act="cycle-pick" data-cycle="' + k + '">' + I(k === 'quick' ? 'fastForward' : 'calendar', 22) + '<span><b>' + C.cycles[k].label + '</b><small>' + C.cycles[k].hint + '</small></span></button>').join('');
      return '<div class="screen has-cta">' + header('Create a circle', { right: '<button type="button" class="icon-btn ring" data-act="open-sheet" data-sheet="help" aria-label="Help">' + I('help', 22) + '</button>' }) +
        '<div class="pad-x"><div class="create-hero"><div><h2>Start a new <span class="g">Ajo circle</span></h2><p class="muted">Set it up, invite your people and start saving <span aria-hidden="true">💚</span></p></div>' + Art.pot('cp', { people: true }) + '</div>' +
        '<label class="lab" for="f-cname">Circle name</label><div class="field">' + I('users', 20) + '<input id="f-cname" data-field="c-name" type="text" maxlength="' + C.limits.nameMax + '" placeholder="e.g. Family Ajo" autocomplete="off" value="' + esc(f.name) + '"><span class="count" id="c-count">' + f.name.length + '/' + C.limits.nameMax + '</span></div>' +
        '<label class="lab" for="f-camount">Contribution per round</label><div class="field"><span class="ng">₦</span><input id="f-camount" data-field="c-amount" type="text" inputmode="numeric" placeholder="e.g. 50,000" autocomplete="off" value="' + esc(f.amount) + '"><span class="count" id="c-amt-echo">' + naira(U.parseAmount(f.amount)) + '</span></div><p class="hint">This is the amount each member will contribute.</p>' +
        '<label class="lab" for="f-csize">Number of members</label><div class="field">' + I('users', 20) + '<input id="f-csize" data-field="c-size" type="text" inputmode="numeric" maxlength="2" value="' + f.size + '" aria-describedby="size-hint"><span class="stepper"><button type="button" data-act="stepper" data-d="-1" aria-label="Fewer members">' + I('minus', 18) + '</button><button type="button" data-act="stepper" data-d="1" aria-label="More members">' + I('plus', 18) + '</button></span></div><p class="hint" id="size-hint">From ' + C.limits.minMembers + ' to ' + C.limits.maxMembers + ' members.</p>' +
        '<p class="lab">Cycle length</p><div class="cyc-row" role="radiogroup" aria-label="Cycle length">' + opts + '</div>' +
        '<section class="card preview"><span class="pill pill-green solid">Preview</span><div class="pv"><div class="pv-l">' + bubble('users', 'green', 30) + '<div><b id="pv-name">' + esc(f.name || 'New Ajo Circle') + '</b><small id="pv-cyc"></small><strong id="pv-amt"></strong></div></div>' +
        '<div class="pv-r"><div><small>Members</small><b id="pv-size"></b></div><div><small>Pot each round</small><b id="pv-pot"></b></div></div></div>' +
        '<p class="pv-foot">' + I('lock', 16) + '<span id="pv-dep"></span></p></section>' +
        '<h3 class="lab">Invite your people</h3><p class="muted small">Share your link on WhatsApp to invite members.</p>' +
        '<div class="link-box dashed"><span>' + I('link', 20) + '</span><code>' + esc(inviteDisplay(f.code)) + '</code><button type="button" class="link-btn" data-act="copy-link" data-code="' + f.code + '">Copy</button></div>' +
        '<p class="small muted center safe-note">' + I('shieldCheck', 16) + ' Invites are secure and can only be joined once.</p>' +
        '<p class="err" id="create-err" role="alert">' + esc(f.error) + '</p></div></div>' +
        '<div class="cta-bar two">' + primaryBtn('Create circle', 'create') + '<button type="button" class="btn btn-outline" data-act="create-share">' + I('whatsapp', 22) + '<span>Create and share on WhatsApp</span></button></div>';
    }

    function confirmScreen() {
      const v = chain.circleView(ui.params.id);
      if (!v || v.status !== 'active') return '<div class="screen">' + header('Confirm payment') + '<div class="pad"><div class="card empty"><h3>Nothing to pay right now</h3></div></div></div>';
      const bal = chain.getState().wallet.balance;
      const short = bal < v.contribution;
      return '<div class="screen has-cta">' + header('Confirm payment') + '<div class="pad-x">' +
        '<div class="demo-pill">' + I('shieldCheck', 22) + '<div><b>This is demo mode - test funds</b><small>No real money is involved.</small></div></div>' +
        '<div class="conf-hero">' + bubble('users', 'green', 34) + '<h2>Confirm your contribution</h2><p class="muted">You’re about to contribute to ' + esc(v.name) + '.</p></div>' +
        '<section class="card summary"><h3>Payment summary</h3><div class="sum-circle">' + bubble(CIRCLE_ICONS[v.icon] || 'home', 'green', 30) + '<div><b>' + esc(v.name) + '</b> <span class="pill pill-mint">Active</span><small>' + v.cycleLabel + ' circle · ' + v.size + ' members</small></div></div>' +
        '<dl><div><dt>' + bubble('wallet', 'green', 20) + 'Contribution amount</dt><dd class="big">' + naira(v.contribution) + '</dd></div>' +
        '<div><dt>' + bubble('calendar', 'green', 20) + '<span>For<small>Round ' + v.roundNumber + ' of ' + v.size + '</small></span></dt><dd>' + (v.cycle === 'monthly' ? U.fmtMonthYear(v.due - 1) : 'Ends ' + payoutDate(v, v.due)) + '</dd></div>' +
        '<div><dt>' + bubble('user', 'green', 20) + '<span>From<small>You (' + esc(U.firstName(chain.getState().user.name)) + ')</small></span></dt><dd></dd></div>' +
        '<div><dt>' + bubble('receipt', 'green', 20) + '<span>Fees<small>Ajo charges</small></span></dt><dd class="pos">' + naira(0) + '<small>No fees</small></dd></div></dl>' +
        '<div class="note ok">' + I('shieldCheck', 26) + '<div><b>No fees. 100% goes to the circle.</b><span>What you see is what the circle gets.</span></div></div></section>' +
        '<div class="note warn">' + I('info', 24) + '<div><b>Demo mode</b><span>This payment uses test funds and is not real money. Wallet balance: <b>' + naira(bal) + '</b>' + (short ? '. You need more demo funds to pay.' : '.') + '</span></div></div></div></div>' +
        '<div class="cta-bar">' + primaryBtn(short ? 'Add demo funds and pay' : 'Confirm', 'confirm-pay', { id: v.id, icon: 'lock' }) + '<p class="center small muted secure">' + I('shieldCheck', 14) + ' Secure and private</p></div>';
    }

    function payoutScreen() {
      const r = chain.payoutReceipt(ui.params.circleId, Number(ui.params.cycle));
      if (!r) return '<div class="screen">' + header('Payout') + '<div class="pad"><div class="card empty"><h3>Receipt not found</h3></div></div></div>';
      const who = r.toMe ? 'You received' : esc(r.recipientName || 'The circle') + ' received';
      return '<div class="screen payout">' + Art.confetti() +
        '<button type="button" class="icon-btn x-close" data-act="back" aria-label="Close">' + I('x', 22) + '</button>' +
        '<div class="po-check">' + I('check', 44) + '</div><h1>' + (r.toMe ? 'Payout received! <span aria-hidden="true">🎉</span>' : 'Payout sent') + '</h1>' +
        '<p class="muted center">' + (r.toMe ? 'Your pot has been credited successfully.' : 'The pot was paid out to ' + esc(r.recipientName) + '.') + '</p>' +
        '<span class="pill pill-mint chip-c">' + I('users', 18) + esc(r.circleName) + '</span>' +
        '<p class="muted center mt2">' + who + '</p><p class="po-amt">' + naira(r.amount) + '</p>' +
        (r.toMe ? '<p class="center pos small">' + I('shieldCheck', 16) + ' Paid to your Ajo wallet</p>' : '') +
        (r.shortBy ? '<p class="center small warn-t">' + naira(r.shortBy) + ' was missing because a member had defaulted.</p>' : '') +
        '<section class="card thanks"><h3>Thanks to these amazing people</h3><p class="muted small">They contributed to this payout</p><ul>' +
        r.contributors.map((c) => '<li>' + avatar(c.name, c.id, 'md') + '<span>' + esc(c.name) + (c.isMe ? ' <em>(you)</em>' : '') + (c.source === 'deposit' ? '<small>Covered by deposit</small>' : '') + '</span><b>' + naira(c.amount) + '</b></li>').join('') +
        '</ul><div class="total-row"><span><small>Total contributed</small>' + r.contributors.length + ' members</span><b>' + naira(r.amount) + '</b></div></section>' +
        '<p class="center small muted">' + I('shieldCheck', 16) + ' Your payout is secure with Ajo</p>' +
        primaryBtn('Done', 'back', { cls: 'mt' }) + '</div>';
    }

    function joinScreen() {
      const c = chain.findByCode(ui.params.code);
      if (!c) return '<div class="screen">' + header('Join a circle') + '<div class="pad"><div class="card empty">' + Art.empty('jn') + '<h3>We couldn’t find that invite</h3><p class="muted">In this demo, circles live in your browser, so an invite only opens on the device that created it. Try the code <b>DEMO2026</b> from the Circles tab.</p></div></div></div>';
      const v = chain.circleView(c.id);
      if (v.isMember) return '<div class="screen">' + header('Join a circle') + '<div class="pad"><div class="card empty"><h3>You’re already in ' + esc(v.name) + '</h3>' + primaryBtn('Open circle', 'open-circle', { id: v.id, cls: 'mt' }) + '</div></div></div>';
      const full = v.status !== 'forming' || v.memberCount >= v.size;
      return '<div class="screen has-cta">' + header('Join a circle') + '<div class="pad-x"><div class="cd-head"><span class="big-bub">' + I(CIRCLE_ICONS[v.icon] || 'users', 40) + '</span><div><h2 class="cd-name">' + esc(v.name) + '</h2><p class="muted">Invited by ' + esc(v.creatorName) + '</p></div></div>' +
        '<div class="stat2"><div>' + bubble('wallet', 'green', 22) + '<span><small>' + v.cycleLabel + ' contribution</small><b>' + naira(v.contribution) + '</b></span></div><div>' + bubble('users', 'green', 22) + '<span><small>Members</small><b>' + v.memberCount + ' of ' + v.size + '</b></span></div></div>' +
        '<section class="card"><h3>What you are agreeing to</h3><ul class="checks"><li>' + I('check', 18) + 'Pay ' + naira(v.contribution) + ' every ' + v.cycleNoun + ' until everyone has been paid.</li><li>' + I('check', 18) + 'Lock a ' + naira(chain.depositFor(v.contribution)) + ' security deposit, returned when the circle ends.</li><li>' + I('check', 18) + 'Receive the ' + naira(v.pot) + ' pot once, on your turn.</li><li>' + I('check', 18) + 'No fees. The payout order is drawn at random.</li></ul></section></div></div>' +
        '<div class="cta-bar">' + (full ? primaryBtn('This circle is full', 'noop', { disabled: true }) : primaryBtn('Join circle · ' + naira(chain.depositFor(v.contribution)) + ' deposit', 'join-circle', { id: v.id })) + '</div>';
    }

    /* ================= sheets ================= */

    function sheetShell(title, body, o) {
      o = o || {};
      return '<div class="sheet-wrap"><div class="backdrop" data-act="close-sheet"></div><section class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '" tabindex="-1"><div class="grab"></div>' +
        '<header class="sheet-h"><h2>' + esc(title) + '</h2><button type="button" class="icon-btn" data-act="close-sheet" aria-label="Close">' + I('x', 20) + '</button></header><div class="sheet-b">' + body + '</div></section></div>';
    }

    function row(icon, tone, title, sub, act, data) {
      const attrs = data ? Object.keys(data).map((k) => ' data-' + k + '="' + esc(data[k]) + '"').join('') : '';
      return '<button type="button" class="srow" data-act="' + act + '"' + attrs + '>' + bubble(icon, tone, 20) + '<span><b>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + I('chevronRight', 18) + '</button>';
    }

    function sheetHtml() {
      const s = ui.sheet;
      if (!s) return '';
      const sim = chain.capabilities && chain.capabilities.simulate;
      switch (s.name) {
        case 'demo': {
          const st = chain.getState();
          const days = Math.round(st.clockOffset / 86400000 * 10) / 10;
          return sheetShell('Demo tools', '<p class="muted small">Everything here is simulated. Use it to see a full savings round without waiting weeks.</p>' +
            '<div class="tool-grp"><h3>Wallet</h3>' + row('coins', 'gold', 'Add demo funds', '+' + naira(C.fundsDrip) + ' test money', 'demo-funds') + '</div>' +
            (sim ? '<div class="tool-grp"><h3>Move a round forward</h3>' +
              row('users', 'green', 'Friends contribute now', 'Everyone else pays for the current round', 'demo-friends') +
              row('fastForward', 'blue', 'Skip to the next round', 'Moves the clock on. Anyone unpaid is covered by their deposit' + (days ? ' (clock is ' + days + ' days ahead)' : ''), 'demo-skip') + '</div>' +
              '<div class="tool-grp"><h3>Start over</h3>' + row('refresh', 'grey', 'Reset with sample circles', 'Back to the pre-filled demo', 'demo-reset-sample') +
              row('refresh', 'grey', 'Reset to an empty account', 'No circles, empty wallet', 'demo-reset-empty') + '</div>' : '') +
            '<p class="small muted center net">' + I('flask', 14) + ' ' + C.network.name + ' · test funds only</p>');
        }
        case 'funds':
          return sheetShell('Add demo funds to continue', '<p class="muted">You need ' + (s.needed ? '<b>' + naira(s.needed) + '</b>' : 'more demo funds') + ' to do this. Demo funds are free test money, so nothing real is spent.</p>' +
            primaryBtn('Add ' + naira(C.fundsDrip) + ' demo funds', 'funds-add', { icon: 'wallet', cls: 'mt' }));
        case 'safety':
          return sheetShell('How Ajo keeps your circle safe', '<ul class="why">' +
            '<li>' + bubble('lock', 'green', 20) + '<span><b>Security deposits</b>Everyone locks one contribution when they join. If someone misses a round, their deposit covers it so the person being paid is not short. Deposits come back when the circle ends.</span></li>' +
            '<li>' + bubble('shuffle', 'green', 20) + '<span><b>Fair payout order</b>The order is drawn at random when the circle starts. Nobody can pick their spot or change it later.</span></li>' +
            '<li>' + bubble('shieldCheck', 'green', 20) + '<span><b>Rules nobody can edit</b>Contributions and payouts follow a smart contract. There is no admin who can hold your money or change the rules.</span></li>' +
            '<li>' + bubble('receipt', 'green', 20) + '<span><b>Open record</b>Every contribution and payout is recorded, so the whole circle can see who has paid.</span></li></ul>' +
            '<p class="small muted">This demo runs on test funds and simulates those rules in your browser.</p>');
        case 'trust':
          return sheetShell('How your trust score works', '<p class="muted">Your score starts at 60 and moves with how you behave in circles.</p><ul class="why">' +
            '<li>' + bubble('calendarCheck', 'green', 20) + '<span><b>On-time contributions add points</b>Each contribution you make before the round closes raises your score, up to a cap.</span></li>' +
            '<li>' + bubble('clock', 'gold', 20) + '<span><b>Late rounds cost points</b>If your deposit has to cover a missed round, your score drops.</span></li>' +
            '<li>' + bubble('alert', 'red', 20) + '<span><b>Defaulting costs the most</b>Missing a payment with no deposit left drops your score sharply.</span></li></ul>' +
            '<p class="small muted">Higher scores can unlock larger circles and lower deposits once Ajo goes live.</p>');
        case 'help':
          return sheetShell('Quick help', '<ul class="why"><li>' + bubble('users', 'green', 20) + '<span><b>What is an Ajo?</b>A group saves together. Each round everyone pays the same amount and one person takes the whole pot, until everyone has had a turn.</span></li>' +
            '<li>' + bubble('wallet', 'green', 20) + '<span><b>Where does the money sit?</b>In your Ajo wallet. In this demo it is test money, so you can add more any time.</span></li>' +
            '<li>' + bubble('lock', 'green', 20) + '<span><b>What is the security deposit?</b>One contribution, locked while you are in a circle and returned at the end. It protects the group if someone misses a payment.</span></li></ul>');
        case 'terms':
          return sheetShell('Terms and privacy', '<p class="muted">Ajo is a demonstration. It uses test funds only, never asks for real money or bank details, and stores your demo data in this browser. Nothing you enter here is sent to a server.</p><p class="muted">A live version would publish full terms and a privacy policy before handling real money.</p>');
        case 'settings': {
          const th = chain.getState().settings.theme;
          const seg = ['system', 'light', 'dark'].map((t) => '<button type="button" role="radio" aria-checked="' + (th === t) + '" class="' + (th === t ? 'on' : '') + '" data-act="theme" data-theme-val="' + t + '">' + t[0].toUpperCase() + t.slice(1) + '</button>').join('');
          return sheetShell('Settings', '<div class="tool-grp"><h3>Appearance</h3><div class="seg" role="radiogroup" aria-label="Appearance">' + seg + '</div></div>' +
            '<div class="tool-grp"><h3>Demo</h3>' + row('flask', 'green', 'Demo tools', 'Add funds, move rounds forward, reset', 'open-sheet', { sheet: 'demo' }) + '</div>' +
            '<div class="tool-grp"><h3>About</h3><p class="small muted">Network: ' + C.network.name + ' (testnet). Token: ' + C.token.name + ' (' + C.token.symbol + '), shown 1:1 in naira.</p></div>' +
            '<div class="tool-grp">' + row('logout', 'red', 'Sign out', 'Your demo data stays in this browser', 'signout') + '</div>');
        }
        case 'edit':
          return sheetShell('Your profile', '<label class="lab" for="f-pname">Display name</label><label class="field" for="f-pname">' + I('user', 20) + '<input id="f-pname" data-field="p-name" data-enter="edit-save" type="text" maxlength="40" value="' + esc(chain.getState().user.name) + '"></label>' +
            '<p class="err" id="edit-err" role="alert"></p>' + primaryBtn('Save', 'edit-save', { cls: 'mt' }));
        case 'invite': {
          const v = chain.circleView(s.id);
          if (!v) return '';
          return sheetShell('Invite to ' + v.name, '<div class="link-box"><span>' + I('link', 20) + '</span><code>' + esc(inviteDisplay(v.code)) + '</code><button type="button" class="link-btn" data-act="copy-link" data-code="' + v.code + '">Copy</button></div>' +
            '<a class="btn btn-primary mt" target="_blank" rel="noopener" href="' + esc(whatsappHref(v)) + '">' + I('whatsapp', 22) + '<span>Share on WhatsApp</span></a><p class="small muted center mt">Invite code <b class="code">' + esc(v.code) + '</b></p>');
        }
        case 'circlemenu': {
          const v = chain.circleView(s.id);
          if (!v) return '';
          return sheetShell(v.name, row('receipt', 'green', 'View details', 'Payout order, countdown and rules', 'open-circle', { id: v.id }) +
            (v.status === 'forming' ? row('link', 'green', 'Share invite link', 'Invite people to fill the circle', 'open-sheet', { sheet: 'invite', id: v.id }) : '') +
            row('shieldCheck', 'green', 'How this circle stays safe', 'Deposits, random order, open record', 'open-sheet', { sheet: 'safety' }));
        }
        default: return '';
      }
    }

    /* ================= render ================= */

    function screenHtml() {
      switch (ui.screen) {
        case 'splash': return splashScreen();
        case 'onboarding': return onboardingScreen();
        case 'signup': return signupScreen();
        case 'otp': return otpScreen();
        case 'name': return nameScreen();
        case 'home': return homeScreen();
        case 'circles': return circlesScreen();
        case 'activity': return activityScreen();
        case 'wallet': return walletScreen();
        case 'profile': return profileScreen();
        case 'circle': return circleScreen();
        case 'create': return createScreen();
        case 'confirm': return confirmScreen();
        case 'payout': return payoutScreen();
        case 'join': return joinScreen();
        default: return homeScreen();
      }
    }

    let lastKey = '';
    function render() {
      if (!appEl) return;
      const keep = appEl.querySelector('.screen');
      const key = ui.screen + ':' + JSON.stringify(ui.params);
      const top = keep && key === lastKey ? keep.scrollTop : 0;
      const html = screenHtml();
      const isTab = TABS.indexOf(ui.screen) >= 0;
      const hasSession = chain.hasSession();
      const stage = host && host.closest('.stage');
      if (stage) stage.classList.toggle('has-session', hasSession);
      const content = html + (isTab ? tabbar() : '');
      appEl.innerHTML = (hasSession ? sidebar() : '') + '<div class="app-main">' + content + '</div>' +
        '<div class="overlay" id="overlay">' + sheetHtml() + '</div><div class="toast-host" id="toast-host" aria-live="polite">' + (ui.toastHtml || '') + '</div>';
      appEl.setAttribute('data-screen', ui.screen);
      const sc = appEl.querySelector('.screen');
      if (sc && top) sc.scrollTop = top;
      lastKey = key;
      if (ui.screen === 'create') updateCreatePreview();
      updateCountdowns();
      applyTheme();
      if (ui.sheet) { const sh = appEl.querySelector('.sheet'); if (sh) sh.focus({ preventScroll: true }); }
    }

    function scheduleRender() {
      if (renderQueued) return;
      renderQueued = true;
      (root.requestAnimationFrame || root.setTimeout)(() => {
        renderQueued = false;
        const a = document.activeElement;
        if (a && appEl && appEl.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) { renderPending = true; return; }
        render();
      });
    }

    function updateCountdowns() {
      if (!appEl) return;
      appEl.querySelectorAll('[data-cd]').forEach((el) => {
        const p = U.splitDuration(Number(el.getAttribute('data-cd')) - chain.now());
        const set = (u, v) => { const n = el.querySelector('[data-u="' + u + '"]'); if (n) n.textContent = U.pad2(v); };
        set('d', p.d); set('h', p.h); set('m', p.m); set('s', p.s);
      });
    }

    function applyTheme() {
      const t = chain.getState().settings.theme;
      const el = document.documentElement;
      if (t === 'light' || t === 'dark') { el.setAttribute('data-theme', t); themeSetByUs = true; }
      else if (themeSetByUs) { el.removeAttribute('data-theme'); themeSetByUs = false; }
    }

    /* The toast markup is kept in ui.toastHtml so a re-render does not wipe it. */
    function toast(msg, kind) {
      ui.toastHtml = '<div class="toast ' + (kind || '') + '" role="status">' + (kind === 'err' ? I('alert', 18) : I('checkCircle', 18)) + '<span>' + esc(msg) + '</span></div>';
      const hostEl = appEl && appEl.querySelector('#toast-host');
      if (hostEl) hostEl.innerHTML = ui.toastHtml;
      root.clearTimeout(toastTimer);
      toastTimer = root.setTimeout(() => {
        ui.toastHtml = '';
        const h = appEl && appEl.querySelector('#toast-host');
        if (h) h.innerHTML = '';
      }, 3000);
    }

    /* ================= navigation ================= */

    function hashFor(screen, params) {
      if (TABS.indexOf(screen) >= 0) return screen;
      if (screen === 'circle') return 'circle-' + params.id;
      if (screen === 'join') return 'join-' + params.code;
      return '';
    }
    function syncHash() {
      try {
        const h = hashFor(ui.screen, ui.params);
        const cur = (root.location.hash || '').replace(/^#/, '');
        if (h === cur) return;
        if (h) root.history.replaceState(null, '', '#' + h);
        else if (cur) root.history.replaceState(null, '', root.location.pathname + root.location.search);
      } catch (e) { /* hash sync is optional */ }
    }
    function parseHash() {
      let h = '';
      try { h = (root.location.hash || '').replace(/^#/, ''); } catch (e) { return null; }
      if (!h) return null;
      if (TABS.indexOf(h) >= 0) return { screen: h, params: {} };
      let m = /^circle-([a-z0-9]+)$/i.exec(h);
      if (m) return { screen: 'circle', params: { id: m[1] } };
      m = /^join-([A-Za-z0-9]+)$/.exec(h);
      if (m) return { screen: 'join', params: { code: m[1].toUpperCase() } };
      return null;
    }

    function go(screen, params, o) {
      o = o || {};
      if (AUTH_SCREENS.indexOf(screen) < 0 && !chain.hasSession()) {
        ui.afterAuth = { screen: screen, params: params || {} };
        screen = chain.getState().settings.onboarded ? 'signup' : 'onboarding'; params = {};
      }
      if (o.reset || TABS.indexOf(screen) >= 0) ui.stack = [];
      else if (!o.replace && ui.screen !== 'splash') ui.stack.push({ screen: ui.screen, params: ui.params });
      ui.screen = screen; ui.params = params || {}; ui.sheet = null;
      if (screen === 'activity') { ui.unreadBefore = chain.getState().seenAt; chain.markSeen(); return syncHash(); }
      render(); syncHash();
      const sc = appEl && appEl.querySelector('.screen'); if (sc) sc.scrollTop = 0;
    }

    function back() {
      const prev = ui.stack.pop();
      if (prev) { ui.screen = prev.screen; ui.params = prev.params; ui.sheet = null; render(); syncHash(); }
      else go('home', {}, { reset: true });
    }

    function openSheet(name, data) { ui.sheet = Object.assign({ name: name }, data || {}); render(); }
    function closeSheet() { if (!ui.sheet) return; ui.sheet = null; ui.afterFunds = null; render(); }

    function needFunds(needed, after) {
      ui.afterFunds = after;
      ui.sheet = { name: 'funds', needed: needed };
      render();
    }

    function afterLogin() {
      const next = ui.afterAuth;
      ui.afterAuth = null;
      if (next && next.screen && AUTH_SCREENS.indexOf(next.screen) < 0) go(next.screen, next.params, { reset: true });
      else go('home', {}, { reset: true });
    }

    /* ================= create form helpers ================= */

    function formValues() {
      const f = ui.form;
      return { name: f.name.trim(), contribution: U.parseAmount(f.amount), size: Math.round(Number(f.size) || 0), cycle: f.cycle, code: f.code };
    }

    function updateCreatePreview() {
      const f = formValues();
      const set = (id, txt) => { const n = appEl.querySelector('#' + id); if (n) n.textContent = txt; };
      const sizeOk = f.size >= C.limits.minMembers && f.size <= C.limits.maxMembers;
      set('pv-name', f.name || 'New Ajo Circle');
      set('pv-cyc', C.cycles[f.cycle].label + ' contribution');
      set('pv-amt', naira(f.contribution));
      set('pv-size', sizeOk ? String(f.size) : '-');
      set('pv-pot', sizeOk ? naira(f.contribution * f.size) : '-');
      set('pv-dep', 'You lock a refundable security deposit of ' + naira(chain.depositFor(f.contribution)) + ' when you create the circle.');
      set('c-count', ui.form.name.length + '/' + C.limits.nameMax);
      set('c-amt-echo', naira(f.contribution));
      const prev = appEl.querySelector('.preview');
      if (prev) prev.classList.toggle('ghost', !f.name && !f.contribution);
    }

    function submitCreate(share) {
      const f = formValues();
      ui.form.error = '';
      try {
        const id = chain.createCircle({ name: f.name, contribution: f.contribution, size: f.size, cycle: f.cycle, code: f.code, icon: 'users' });
        const v = chain.circleView(id);
        ui.form = { name: '', amount: '', size: 8, cycle: 'monthly', code: U.inviteCode(8), error: '' };
        go('circle', { id: id }, { replace: true });
        toast('Circle created');
        if (share) {
          let opened = null;
          try { opened = root.open(whatsappHref(v), '_blank', 'noopener'); } catch (e) { opened = null; }
          if (!opened) U.copyText(inviteUrl(v.code)).then((ok) => toast(ok ? 'Invite link copied. Paste it in WhatsApp.' : 'Copy the invite link below to share it.'));
        }
      } catch (err) {
        if (err.userMessage === 'NEED_FUNDS') return needFunds(chain.depositFor(f.contribution), { act: share ? 'create-share' : 'create' });
        ui.form.error = err.userMessage || 'Something went wrong. Please try again.';
        const n = appEl.querySelector('#create-err'); if (n) n.textContent = ui.form.error;
        if (n) n.scrollIntoView({ block: 'center' });
      }
    }

    /* ================= actions ================= */

    const A = {
      noop() {},
      back() { back(); },
      tab(el) { go(el.dataset.tab, {}, { reset: true }); },
      'skip-onboard'() { chain.setOnboarded(); go('signup', {}, { reset: true }); },
      'next-onboard'() {
        if (ui.onboard < SLIDES.length - 1) { ui.onboard++; render(); } else { chain.setOnboarded(); go('signup', {}, { reset: true }); }
      },
      'signup-mode'() { ui.auth.mode = ui.auth.mode === 'phone' ? 'email' : 'phone'; ui.auth.error = ''; render(); },
      'signup-continue'() {
        const a = ui.auth;
        if (a.mode === 'phone') {
          const d = a.phone.replace(/\D/g, '').replace(/^0/, '');
          if (!/^[789]\d{9}$/.test(d)) { a.error = 'Enter a valid Nigerian mobile number, for example 801 234 5678.'; return render(); }
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(a.email.trim())) { a.error = 'Enter a valid email address.'; return render(); }
        a.error = ''; a.otp = '';
        go('otp', {}, { replace: false });
      },
      'otp-fill'() { ui.auth.otp = '123456'; render(); },
      'otp-resend'() { toast('A new code was sent (demo).'); },
      'otp-verify'() {
        const a = ui.auth;
        if (!/^\d{6}$/.test(a.otp)) { a.error = 'Enter the 6-digit code.'; return render(); }
        a.error = ''; go('name', {}, { replace: true });
      },
      'finish-name'() {
        const a = ui.auth;
        if (a.name.trim().length < 2) { a.error = 'Enter your name so circle members know who you are.'; return render(); }
        const phone = a.mode === 'phone' ? a.phone.replace(/\D/g, '').replace(/^0/, '').replace(/^(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3') : '';
        chain.startSession({ name: a.name, phone: phone, email: a.mode === 'email' ? a.email.trim() : '', sample: a.sample });
        ui.stack = [];
        afterLogin();
        toast('Welcome to Ajo, ' + U.firstName(a.name));
      },
      'open-circle'(el) { go('circle', { id: el.dataset.id }); },
      'circle-menu'(el) { openSheet('circlemenu', { id: el.dataset.id }); },
      'open-sheet'(el) { const d = Object.assign({}, el.dataset); const name = d.sheet; delete d.sheet; delete d.act; openSheet(name, d); },
      'close-sheet'() { closeSheet(); },
      'go-create'() { go('create'); },
      'circles-tab'(el) { ui.circlesTab = el.dataset.tab; render(); },
      'filter-feed'(el) { ui.feedFilter = el.dataset.filter; render(); },
      'try-code'() { ui.joinCode = 'DEMO2026'; render(); },
      'join-code'() {
        const c = chain.findByCode(ui.joinCode);
        if (!c) { ui.joinError = 'No circle matches that code. Check it and try again.'; return render(); }
        ui.joinError = ''; go('join', { code: c.code });
      },
      'join-circle'(el) {
        try {
          chain.joinCircle(el.dataset.id);
          toast('You joined the circle');
          go('circle', { id: el.dataset.id }, { replace: true });
        } catch (err) {
          if (err.userMessage === 'NEED_FUNDS') return needFunds(chain.depositFor(chain.circleView(el.dataset.id).contribution), { act: 'join-circle', id: el.dataset.id });
          toast(err.userMessage || 'Could not join', 'err');
        }
      },
      'cycle-pick'(el) { ui.form.cycle = el.dataset.cycle; render(); },
      stepper(el) {
        const n = U.clamp((Math.round(Number(ui.form.size) || 0)) + Number(el.dataset.d), C.limits.minMembers, C.limits.maxMembers);
        ui.form.size = n;
        const inp = appEl.querySelector('#f-csize'); if (inp) inp.value = n;
        updateCreatePreview();
      },
      create() { submitCreate(false); },
      'create-share'() { submitCreate(true); },
      'copy-link'(el) {
        U.copyText(inviteUrl(el.dataset.code)).then((ok) => toast(ok ? 'Invite link copied' : 'Select the link and copy it manually', ok ? '' : 'err'));
      },
      'go-confirm'(el) { go('confirm', { id: el.dataset.id }); },
      'confirm-pay'(el) {
        try {
          chain.contribute(el.dataset.id);
          toast('Contribution sent');
          go('circle', { id: el.dataset.id }, { replace: true });
        } catch (err) {
          if (err.userMessage === 'NEED_FUNDS') return needFunds(chain.circleView(el.dataset.id).contribution, { act: 'confirm-pay', id: el.dataset.id });
          toast(err.userMessage || 'Could not send', 'err');
          back();
        }
      },
      'open-payout'(el) {
        if (el.dataset.cycle === '' || el.dataset.cycle == null) return go('circle', { id: el.dataset.id });
        go('payout', { circleId: el.dataset.id, cycle: el.dataset.cycle });
      },
      'demo-funds'() { chain.addDemoFunds(); toast(naira(C.fundsDrip) + ' demo funds added'); },
      'funds-add'() {
        const after = ui.afterFunds;
        chain.addDemoFunds();
        ui.sheet = null; ui.afterFunds = null; render();
        toast(naira(C.fundsDrip) + ' demo funds added');
        if (after && A[after.act]) A[after.act]({ dataset: { id: after.id } });
      },
      'demo-friends'() {
        const n = chain.friendsContribute();
        ui.sheet = null; render();
        toast(n ? n + (n === 1 ? ' friend' : ' friends') + ' contributed' : 'Everyone has already contributed this round', n ? '' : 'err');
      },
      'demo-skip'() {
        const ok = chain.skipToNextRound();
        ui.sheet = null; render();
        toast(ok ? 'Moved to the next round' : 'No active circle to move forward', ok ? '' : 'err');
      },
      'demo-add-member'(el) { chain.addDemoMember(el.dataset.id); toast('A friend joined'); },
      'demo-reset-sample'() { chain.resetDemo(true); ui.sheet = null; go('home', {}, { reset: true }); toast('Reset with sample circles'); },
      'demo-reset-empty'() { chain.resetDemo(false); ui.sheet = null; go('home', {}, { reset: true }); toast('Reset to an empty account'); },
      theme(el) { chain.setTheme(el.dataset.themeVal); },
      'edit-save'() {
        const inp = appEl.querySelector('#f-pname');
        const val = inp ? inp.value.trim() : '';
        if (val.length < 2) { const e = appEl.querySelector('#edit-err'); if (e) e.textContent = 'Enter at least 2 characters.'; return; }
        chain.updateProfile({ name: val }); ui.sheet = null; render(); toast('Profile updated');
      },
      'avatar-pick'() {
        const input = appEl.querySelector('.avatar-input');
        if (input) input.click();
      },
      signout() { chain.signOut(); ui.auth = { mode: 'phone', phone: '', email: '', otp: '', name: '', sample: true, error: '' }; ui.sheet = null; go('signup', {}, { reset: true }); }
    };

    /* ================= input handling ================= */

    function onInput(e) {
      const t = e.target;
      const f = t && t.getAttribute && t.getAttribute('data-field');
      if (!f) return;
      const a = ui.auth;
      if (f === 'phone') {
        const d = t.value.replace(/\D/g, '').slice(0, 11);
        const s = d.replace(/^(\d{3})(\d{0,3})(\d{0,4}).*/, (m, x, y, z) => [x, y, z].filter(Boolean).join(' '));
        t.value = d.length > 3 ? s : d; a.phone = t.value; a.error = ''; const er = appEl.querySelector('#auth-err'); if (er) er.textContent = '';
      } else if (f === 'email') { a.email = t.value; a.error = ''; const er = appEl.querySelector('#auth-err'); if (er) er.textContent = ''; }
      else if (f === 'otp') {
        t.value = t.value.replace(/\D/g, '').slice(0, 6); a.otp = t.value; a.error = ''; const er = appEl.querySelector('#auth-err'); if (er) er.textContent = '';
        if (a.otp.length === 6) A['otp-verify']();
      } else if (f === 'auth-name') { a.name = t.value; a.error = ''; const er = appEl.querySelector('#auth-err'); if (er) er.textContent = ''; }
      else if (f === 'sample') { a.sample = !!t.checked; }
      else if (f === 'join-code') { t.value = t.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); ui.joinCode = t.value; ui.joinError = ''; const er = appEl.querySelector('#join-err'); if (er) er.textContent = ''; }
      else if (f === 'c-name') { ui.form.name = t.value.slice(0, C.limits.nameMax); updateCreatePreview(); }
      else if (f === 'c-amount') {
        const before = t.value.slice(0, t.selectionStart || 0).replace(/\D/g, '').length;
        const n = U.parseAmount(t.value);
        t.value = n ? U.groupDigits(n) : '';
        ui.form.amount = t.value;
        let seen = 0, pos = t.value.length;
        for (let i = 0; i < t.value.length; i++) { if (/\d/.test(t.value[i])) seen++; if (seen === before) { pos = i + 1; break; } }
        if (before === 0) pos = 0;
        try { t.setSelectionRange(pos, pos); } catch (er) { /* ignore */ }
        updateCreatePreview();
      } else if (f === 'c-size') {
        t.value = t.value.replace(/\D/g, '').slice(0, 2); ui.form.size = t.value === '' ? '' : Number(t.value); updateCreatePreview();
      }
    }

    function onKeydown(e) {
      if (e.key === 'Escape' && ui.sheet) { closeSheet(); return; }
      if (e.key === 'Enter') {
        const t = e.target;
        const nxt = t && t.getAttribute && t.getAttribute('data-enter');
        if (nxt) { e.preventDefault(); if (A[nxt]) A[nxt]({ dataset: {} }); return; }
        if (t && t.getAttribute && t.getAttribute('role') === 'button' && t.getAttribute('data-act')) { e.preventDefault(); t.click(); }
      }
    }

    function onClick(e) {
      const el = e.target.closest && e.target.closest('[data-act]');
      if (!el || !appEl || !appEl.contains(el)) return;
      const act = el.getAttribute('data-act');
      if (A[act]) { if (el.tagName === 'A') return; A[act](el, e); }
    }

    function onChange(e) {
      const t = e.target;
      if (t && t.getAttribute && t.getAttribute('data-field') === 'avatar-file') {
        const file = t.files && t.files[0];
        t.value = '';
        if (!file) return;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast('Choose a JPG, PNG, or WebP image.', 'err'); return; }
        if (file.size > 8 * 1024 * 1024) { toast('Choose an image smaller than 8 MB.', 'err'); return; }
        compressAvatar(file).then((image) => {
          chain.updateProfile({ avatar: image });
          render();
          toast('Profile picture updated');
        }).catch(() => toast('That image could not be processed. Try another one.', 'err'));
        return;
      }
      if (t && t.getAttribute && t.getAttribute('data-field') === 'sample') ui.auth.sample = !!t.checked;
    }

    function compressAvatar(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = () => {
          const image = new Image();
          image.onerror = reject;
          image.onload = () => {
            try {
              const side = Math.min(image.naturalWidth, image.naturalHeight);
              const sx = (image.naturalWidth - side) / 2;
              const sy = (image.naturalHeight - side) / 2;
              const encode = (size, quality) => {
                const canvas = document.createElement('canvas');
                canvas.width = size; canvas.height = size;
                const context = canvas.getContext('2d');
                if (!context) throw new Error('Canvas is unavailable');
                context.fillStyle = '#ffffff'; context.fillRect(0, 0, size, size);
                context.drawImage(image, sx, sy, side, side, 0, 0, size, size);
                let result = canvas.toDataURL('image/webp', quality);
                if (result.indexOf('data:image/webp,') !== 0) result = canvas.toDataURL('image/jpeg', quality);
                return result;
              };
              let result = encode(256, 0.78);
              if (result.length > 220000) result = encode(192, 0.7);
              if (result.length > 250000) throw new Error('Compressed image is too large');
              resolve(result);
            } catch (error) { reject(error); }
          };
          image.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    }

    /* ================= notices from the engine ================= */

    function handleNotices() {
      const list = chain.takeNotices();
      list.forEach((n) => {
        if (n.type === 'payout_me' && AUTH_SCREENS.indexOf(ui.screen) < 0) {
          root.setTimeout(() => go('payout', { circleId: n.circleId, cycle: n.cycle }), 0);
        }
      });
    }

    /* ================= boot ================= */

    function mount(el) {
      host = el;
      host.innerHTML = '<div class="app" id="ajo-app"></div>';
      appEl = host.querySelector('#ajo-app');
      chain.init();
      applyTheme();
      render();

      document.addEventListener('click', onClick);
      document.addEventListener('input', onInput);
      document.addEventListener('change', onChange);
      document.addEventListener('keydown', onKeydown);
      document.addEventListener('focusout', () => {
        if (renderPending) root.setTimeout(() => { const a = document.activeElement; if (!(a && /^(INPUT|TEXTAREA)$/.test(a.tagName))) { renderPending = false; render(); } }, 50);
      });
      root.addEventListener('hashchange', () => {
        const r = parseHash();
        if (r && chain.hasSession() && (r.screen !== ui.screen || JSON.stringify(r.params) !== JSON.stringify(ui.params)) && ui.screen !== 'splash') go(r.screen, r.params, { replace: true });
      });
      chain.subscribe(() => { handleNotices(); scheduleRender(); });
      root.setInterval(() => { chain.tick(); updateCountdowns(); }, 1000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { chain.tick(); updateCountdowns(); } });

      const first = parseHash();
      root.setTimeout(() => {
        if (chain.hasSession()) {
          if (first && first.screen !== 'home') { ui.screen = 'home'; go(first.screen, first.params, { reset: true }); }
          else go('home', {}, { reset: true });
        } else {
          if (first) ui.afterAuth = first;
          go(chain.getState().settings.onboarded ? 'signup' : 'onboarding', {}, { reset: true });
        }
      }, opts.splashMs == null ? 1700 : opts.splashMs);
    }

    return { mount: mount, go: go, ui: ui, render: render };
  }

  root.AjoUI = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.AjoUI;
})(typeof window !== 'undefined' ? window : globalThis);