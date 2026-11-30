import { AFFINITY_TYPES, AFF_WORD, MODULE_ID, SOCKET, animationNumbers, cap, setting } from './util.mjs';
import { Clocks } from './clocks.mjs';
import { BattleUI } from './hud.mjs';
import { loadBasicConsumables, onReviveUpdate, trackRevive } from './points.mjs';
import { registerSfxSettings, sfx } from './sfx.mjs';
import { FRIENDLY, actorKey, combatantsOf } from './model.mjs';
import { sheetData } from './sheet.mjs';
import { registerCheckDialog } from './check-dialog.mjs';
import { registerBrowserStyle } from './browser-style.mjs';
import { GLOW_DEFAULTS, TurnGlow, TurnGlowConfig, ZeroGlow } from './glow.mjs';
import { registerOpportunityMenu } from './opportunity.mjs';
import { registerConditionTips } from './conditions.mjs';
import { registerProfileStyle } from './npc-profile.mjs';
import { registerAutomation } from './automation.mjs';

const ui2 = new BattleUI();

const api = {
	ui: ui2,
	Clocks,
	open: () => ui2.open(),
	close: () => ui2.close(),
	toggle: () => ui2.toggle(),
	broadcastBanner(data) {
		game.socket.emit(SOCKET, { type: 'banner', data });
		ui2.banner(data);
	},
	sheetData,
	broadcastFloat(data) {
		game.socket.emit(SOCKET, { type: 'float', data });
		handleFloat(data);
	},
};

function handleFloat(data) {
	if (data.typed) ui2.noteTypedFloat(data.actorUuid);
	// Battle Animations draws damage numbers on the token itself; ours would land on top of them
	if (!(data.typed && animationNumbers())) ui2.float(data);
	if (data.reveal && game.users.activeGM?.isSelf && setting('autoRevealAffinities')) revealAffinity(data.reveal);
}

async function revealAffinity({ key, type }) {
	const combat = game.combat;
	if (!combat || !key || !type) return;
	if (combat.getFlag(MODULE_ID, `reveal.${key}.aff.${type}`)) return;
	await combat.setFlag(MODULE_ID, `reveal.${key}.aff.${type}`, true);
}

/* ------------------------------------------------------------------ */
/*  Settings                                                           */
/* ------------------------------------------------------------------ */

function registerSettings() {
	const reg = (key, data) => game.settings.register(MODULE_ID, key, { config: true, ...data });
	const rerender = () => ui2.scheduleRender();

	reg('replaceSystemHud', { name: 'Replace the Project FU combat HUD', hint: 'Hides the system’s experimental combat HUD and turns its per-user toggle off. Reload after changing.', scope: 'world', type: Boolean, default: true, requiresReload: true });
	reg('hideUnstudied', { name: 'Hide unstudied enemy stats from players', hint: 'Players see enemy level, HP numbers, Traits and Affinities only as far as the party has Studied them (read from the active Party), or as the GM reveals them in the target panel.', scope: 'world', type: Boolean, default: true, onChange: rerender });
	reg('autoRevealAffinities', { name: 'Reveal an Affinity when it is hit', hint: 'When damage of a type lands on an enemy, players learn that Affinity.', scope: 'world', type: Boolean, default: true });
	reg('playersFillClocks', { name: 'Players change clocks directly', hint: 'Off: a player’s Objective result is sent to the GM to approve. On: it applies at once.', scope: 'world', type: Boolean, default: false });
	reg('tickClocksEachRound', { name: 'Tick round clocks automatically', hint: 'Clocks marked “+1 each round” fill one section when a round ends.', scope: 'world', type: Boolean, default: true });
	registerAutomation(reg);
	reg('surrenderPrompt', { name: 'Surrender or Sacrifice prompt', hint: 'When a Player Character drops to 0 HP, ask their player to Surrender (gain 2 Fabula Points) or Sacrifice.', scope: 'world', type: Boolean, default: true, onChange: rerender });

	reg('sheetDefault', { name: 'Battle UI sheet for new characters', hint: 'Make the Battle UI sheet the default for Player Characters. Each character can still switch sheets from its Sheet button. Reload after changing.', scope: 'world', type: Boolean, default: false, requiresReload: true });
	reg('npcSheetDefault', { name: 'Battle UI sheet for NPCs', hint: 'Make the Battle UI NPC sheet the default for NPCs. Each NPC can still switch from its Sheet button. Reload after changing.', scope: 'world', type: Boolean, default: false, requiresReload: true });
	reg('partySheetDefault', { name: 'Battle UI party sheet', hint: 'Make the Battle UI party sheet the default for parties. Reload after changing.', scope: 'world', type: Boolean, default: false, requiresReload: true });
	const resheet = () => {
		for (const app of foundry.applications.instances?.values?.() ?? []) if (app.element?.classList?.contains('fbui-sheet') && app.rendered) app.render();
	};
	reg('sheetShowInit', { name: 'Sheet: show Initiative', hint: 'Show the INIT tile in the Battle UI sheet header. The Gear tab always lists it.', scope: 'client', type: Boolean, default: false, onChange: resheet });
	reg('sheetShowCrisis', { name: 'Sheet: show Crisis threshold', hint: 'Show the CRISIS tile in the Battle UI sheet header. The HP bar always marks it.', scope: 'client', type: Boolean, default: false, onChange: resheet });
	reg('sheetCrisisTint', { name: 'Sheet: turn red in Crisis', hint: 'The Battle UI sheet changes from blue to red while its character is in Crisis.', scope: 'client', type: Boolean, default: true, onChange: resheet });

	game.settings.register(MODULE_ID, 'turnGlow', { scope: 'world', config: false, type: Object, default: foundry.utils.deepClone(GLOW_DEFAULTS), onChange: () => TurnGlow.reconfigure() });
	game.settings.registerMenu(MODULE_ID, 'turnGlowMenu', { name: 'Turn glow', label: 'Configure turn glow', hint: 'The token whose turn it is glows instead of showing the turn marker. Set the color, style and strength for heroes, enemies and bosses, and how each changes in Crisis.', icon: 'fa-solid fa-sun', type: TurnGlowConfig, restricted: true });

	registerSfxSettings(reg);
	reg('autoOpen', { name: 'Open when a conflict starts', scope: 'client', type: Boolean, default: true });
	reg('uiSize', { name: 'Battle UI size', hint: 'The UI fits itself to your screen; this makes it bigger or smaller on top of that. Also adjustable with A− / A+ in the battle UI.', scope: 'client', type: Number, range: { min: 0.5, max: 2, step: 0.1 }, default: 1, onChange: () => { ui2.layout(); ui2.scheduleRender(); } });
	reg('checkDialog', { name: 'Battle UI check dialog', hint: 'Show Project FU’s check prompt (Attribute, Open, Opposed, Group, Ritual) in the Battle UI look.', scope: 'client', type: Boolean, default: true });
	reg('browserStyle', { name: 'Battle UI compendium browser', hint: 'Show Project FU’s compendium browser in the Battle UI look.', scope: 'client', type: Boolean, default: true });
	reg('opportunityMenu', { name: 'Opportunity menu', hint: 'When one of your Checks crits, open a menu with the Opportunities you can pick: the item’s own, then the world’s opportunity table (Project FU homebrew setting) or the Core Rulebook list.', scope: 'client', type: String, choices: { auto: 'Open as soon as I crit', click: 'Only from the chat card button', off: 'Off (Project FU’s own dialog)' }, default: 'auto' });
	reg('profileStyle', { name: 'Battle UI NPC profile', hint: 'Show Project FU’s NPC profile window (what the party has learned about an adversary) in the Battle UI look.', scope: 'client', type: Boolean, default: true });
	reg('conditionTips', { name: 'Condition cards on tokens', hint: 'Hover a token on the map to see what each of its conditions does and how long it lasts.', scope: 'client', type: Boolean, default: true });
	reg('clearTargetsOnTurn', { name: 'Clear targets when the turn changes', hint: 'Your targets are dropped whenever a turn starts or ends, so the next action starts fresh.', scope: 'client', type: Boolean, default: true });
	reg('banners', { name: 'Action banners', hint: 'Show a banner across the screen when someone acts.', scope: 'client', type: Boolean, default: true });
	reg('floatingNumbers', { name: 'Floating damage numbers', scope: 'client', type: Boolean, default: true });
}

/* ------------------------------------------------------------------ */
/*  Init                                                               */
/* ------------------------------------------------------------------ */

registerCheckDialog();
registerBrowserStyle();
registerConditionTips();
registerProfileStyle();

Hooks.once('init', () => {
	registerSettings();
	game.modules.get(MODULE_ID).api = api;
	game.keybindings.register(MODULE_ID, 'toggle', {
		name: 'Toggle the battle UI',
		editable: [{ key: 'KeyB', modifiers: ['Shift'] }],
		onDown: () => {
			api.toggle();
			return true;
		},
	});
});

Hooks.once('ready', async () => {
	if (game.system.id !== 'projectfu') {
		ui.notifications.warn('Fabula Ultima Battle UI needs the Project FU system.');
		return;
	}
	if (setting('replaceSystemHud')) {
		document.body.classList.add('fbui-replace');
		try {
			if (game.settings.get('projectfu', 'experimentalCombatHud')) {
				await game.settings.set('projectfu', 'experimentalCombatHud', false);
				ui.notifications.info('Battle UI turned off the Project FU combat HUD for you. Reload once to remove it completely.');
			}
		} catch (err) {
			console.warn(`${MODULE_ID} | could not change the system HUD setting`, err);
		}
	}

	game.socket.on(SOCKET, onSocket);
	await hookDamageEvents();
	await loadBasicConsumables();
	ui2.mount();
	TurnGlow.init();
	ZeroGlow.init();
	registerOpportunityMenu();
	for (const c of game.combats ?? []) {
		ui2.lastRound.set(c.id, c.round);
		lastActor.set(c.id, c.combatant?.id ?? null);
	}
	if (game.combat?.started && setting('autoOpen')) ui2.open();
});

/**
 * Project FU announces applied damage (with its type and the Affinity that applied) as a hook. Current versions
 * fire it through Foundry's Hooks; older ones had their own AsyncHooks module. Listen on both.
 */
async function hookDamageEvents() {
	const name = game.projectfu?.hooks?.DAMAGE_EVENT ?? CONFIG.FU?.hooks?.DAMAGE_EVENT ?? 'projectfu.events.damage';
	Hooks.on(name, onDamage);
	try {
		const path = foundry.utils.getRoute('systems/projectfu/module/helpers/async-hooks.mjs');
		const { AsyncHooks } = await import(path);
		AsyncHooks?.on?.(name, onDamage);
	} catch {
		/* current Project FU: the plain hook above covers it */
	}
}

const seenDamage = new WeakSet();

function onDamage(ev) {
	try {
		if (!ev || typeof ev !== 'object' || seenDamage.has(ev)) return;
		seenDamage.add(ev);
		const actor = ev?.actor;
		if (!actor || !game.combat?.started) return;
		const amount = Math.abs(Number(ev.amount) || 0);
		const type = String(ev.type ?? '');
		const absorb = ev.affinity === 'absorption';
		const word = AFF_WORD[ev.affinity];
		const c = combatantsOf(game.combat).find((x) => x.actor === actor || x.actor?.uuid === actor.uuid);
		const data = {
			actorUuid: actor.uuid,
			text: absorb ? `+${amount}` : `−${amount}`,
			sub: [word, type.toUpperCase()].filter(Boolean).join(' · '),
			kind: absorb ? 'heal' : ev.affinity === 'vulnerability' ? 'weak' : ev.affinity === 'resistance' || ev.affinity === 'immunity' ? 'resist' : `dmg ${type}`,
			typed: true,
		};
		if (c && c.faction !== FRIENDLY && AFFINITY_TYPES.some(([k]) => k === type)) data.reveal = { key: actorKey(actor), type };
		api.broadcastFloat(data);
	} catch (err) {
		console.warn(`${MODULE_ID} | damage float`, err);
	}
}

/* ------------------------------------------------------------------ */
/*  Socket                                                             */
/* ------------------------------------------------------------------ */

function onSocket(msg, userId) {
	if (!msg?.type) return;
	switch (msg.type) {
		case 'banner':
			return ui2.banner(msg.data);
		case 'float':
			return handleFloat(msg.data);
		case 'clockApply': {
			// players may only tick clocks, and only when the GM allows it; anything else goes through approval
			const fromGM = !!game.users.get(userId)?.isGM;
			if (game.users.activeGM?.isSelf && (fromGM || (setting('playersFillClocks') && msg.payload?.op === 'tick'))) Clocks.apply(msg.payload);
			return;
		}
		case 'clockRequest':
			if (game.users.activeGM?.isSelf) ui2.addPending(msg.payload);
			return;
		case 'revive':
			return trackRevive(msg.uuids);
		case 'notify':
			if (msg.userId === game.user.id) ui.notifications.info(msg.text);
			return;
	}
}

/* ------------------------------------------------------------------ */
/*  Document hooks                                                     */
/* ------------------------------------------------------------------ */

const rerender = () => ui2.scheduleRender();
for (const h of ['createCombatant', 'updateCombatant', 'deleteCombatant', 'updateActor', 'updateToken', 'createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect', 'createItem', 'updateItem', 'deleteItem', 'canvasReady', 'controlToken', 'collapseSidebar']) {
	Hooks.on(h, rerender);
}
Hooks.on('collapseSidebar', () => setTimeout(() => ui2.layout(), 260));
Hooks.on('targetToken', (user) => {
	if (user === game.user) rerender();
});
Hooks.on('updateScene', (scene, changed) => {
	if (foundry.utils.hasProperty(changed, `flags.${MODULE_ID}`)) rerender();
});
Hooks.on('createCombat', rerender);
Hooks.on('deleteCombat', (combat) => {
	ui2.lastRound.delete(combat.id);
	lastActor.delete(combat.id);
	if (setting('clearTargetsOnTurn') !== false) clearTargets();
	rerender();
});
Hooks.on('combatStart', () => {
	if (setting('autoOpen')) ui2.open();
});

/**
 * Each client drops its own targets when the acting combatant changes, so the last turn's targets don't carry over.
 * The battle screen's own remembered target goes too: Attack, Hinder and Study re-target it when nothing is
 * targeted, which used to bring last turn's target straight back.
 *
 * Some targeting modules put targets back on their own: they remember each token's targets and restore them when the
 * token is selected again, or re-target a moment after the turn starts. So for a short while after the turn changes
 * any new target is dropped, and for the rest of the turn a dropped target that comes back the instant a token is
 * selected is dropped again. Targets picked on purpose (a click, or the battle screen's target panel) are kept.
 */
const SETTLE_MS = 1200; // targets arriving this soon after a turn change are another module's doing
const RESTORE_MS = 250; // a dropped target coming back this soon after a token is selected is a restore
let settleUntil = 0;
let lastControl = 0;
let dropped = new Set(); // token ids released at this turn's change

function clearTargets() {
	ui2.state.target = null;
	dropped = new Set([...(game.user.targets ?? [])].map((t) => t.id));
	settleUntil = Date.now() + SETTLE_MS;
	releaseAll();
	// and again once other modules have reacted to the turn change
	for (const ms of [200, SETTLE_MS]) setTimeout(releaseAll, ms);
}

function releaseAll() {
	if (!game.user.targets?.size) return;
	for (const t of game.user.targets) dropped.add(t.id);
	try {
		if (canvas?.tokens?.setTargets) canvas.tokens.setTargets([]);
		else game.user.updateTokenTargets?.([]);
	} catch (err) {
		console.warn(`${MODULE_ID} | could not clear targets`, err);
	}
	// older cores, or a token the layer call missed (hidden, on another scene): release them one by one
	for (const t of [...(game.user.targets ?? [])]) release(t);
}

function release(token) {
	try {
		token.setTarget(false, { releaseOthers: false, groupSelection: true });
	} catch (err) {
		console.warn(`${MODULE_ID} | could not clear a target`, err);
	}
}

Hooks.on('controlToken', () => (lastControl = Date.now()));
Hooks.on('targetToken', (user, token, targeted) => {
	if (user !== game.user || !targeted || setting('clearTargetsOnTurn') === false) return;
	const now = Date.now();
	if (now - (ui2.targetedAt ?? 0) < RESTORE_MS) return; // the battle screen's target panel
	const settling = now < settleUntil;
	const restored = dropped.has(token.id) && now - lastControl < RESTORE_MS;
	if (settling || restored) setTimeout(() => release(token), 0);
});

const lastActor = new Map();
Hooks.on('updateCombat', (combat, changed) => {
	// Project FU ends a turn by setting system.activeCombatant to null and starts one by setting it to the combatant,
	// so both the end and the start of every turn land here (an Elite acting twice in a row included)
	const turnChanged = foundry.utils.hasProperty(changed, 'system.activeCombatant') || 'turn' in changed || 'round' in changed;
	if (turnChanged && combat === game.combat) {
		const now = combat.system?.activeCombatant ?? combat.combatant?.id ?? null;
		const ended = foundry.utils.hasProperty(changed, 'system.activeCombatant') && changed.system.activeCombatant == null;
		if (lastActor.get(combat.id) !== now || ended) {
			lastActor.set(combat.id, now);
			if (setting('clearTargetsOnTurn') !== false) clearTargets();
		}
	}
	if ('round' in changed) {
		const prev = ui2.lastRound.get(combat.id) ?? 0;
		const round = changed.round;
		ui2.lastRound.set(combat.id, round);
		if (round > prev && combat === game.combat) {
			if (round === 1 && setting('autoOpen') && !ui2.state.open) ui2.open();
			ui2.banner({ side: 'round', who: round === 1 ? 'Conflict start' : 'Round', what: String(round), tgt: '', log: false });
			if (prev >= 1 && game.users.activeGM?.isSelf && setting('tickClocksEachRound')) Clocks.tickRound(prev);
		}
	}
	rerender();
});

/* ------------------------------------------------------------------ */
/*  Chat: action banners, misses, charged-attack cleanup               */
/* ------------------------------------------------------------------ */

Hooks.on('updateChatMessage', rerender);
Hooks.on('createChatMessage', (msg) => {
	if (ui2.state.points) rerender();
	const combat = game.combat;
	if (!combat?.started) return;
	const check = msg.getFlag?.('projectfu', 'Check');
	if (!check) return;
	const speaker = msg.speaker ?? {};
	const c = combatantsOf(combat).find((x) => (speaker.token && x.tokenId === speaker.token) || (!speaker.token && speaker.actor && x.actorId === speaker.actor));
	if (!c) return;
	if (c.hidden && !game.user.isGM) return;
	const action = check.additionalData?.ruleDefinedAction;
	const what = check.itemName || (action ? cap(action) : '');
	if (!what) return;
	const targets = Array.isArray(check.additionalData?.targets) ? check.additionalData.targets : [];
	let tgt = targets.length ? `on ${targets.map((t) => t.name).join(', ')}` : '';
	if (check.critical) tgt += `${tgt ? ' · ' : ''}CRITICAL`;
	else if (check.fumble) tgt += `${tgt ? ' · ' : ''}FUMBLE`;
	const img = '';
	ui2.banner({ side: c.faction === FRIENDLY ? 'hero' : 'foe', who: c.name, what, tgt, img });
	const def = check.type === 'magic' ? 'M.DEF' : 'DEF';
	// Battle Animations shows MISS on the token as the target dodges
	if (!animationNumbers()) {
		for (const t of targets) {
			if (t.result === 'miss') ui2.float({ actorUuid: t.uuid, text: 'MISS', sub: t.difficulty ? `vs ${def} ${t.difficulty}` : '', kind: 'miss' });
		}
	}
	const ch = combat.getFlag(MODULE_ID, 'charge');
	if (ch && ch.cid === c.id && ch.item === check.itemName && game.users.activeGM?.isSelf) combat.unsetFlag(MODULE_ID, 'charge');
});

/* In combat the Battle UI floats its own MISS (unless Battle Animations draws one), so the system's "Miss" text
   over the token would make two: let only ours show */
Hooks.on('canvasReady', () => {
	const iface = canvas?.interface;
	if (!iface?.createScrollingText || iface.createScrollingText.fbuiWrapped) return;
	const orig = iface.createScrollingText;
	const miss = (game.i18n?.localize?.('FU.Miss') || 'Miss').trim().toLowerCase();
	const wrapped = function (origin, text, options) {
		const t = typeof text === 'string' ? text.trim().toLowerCase() : '';
		if ((t === miss || t === 'miss') && game.combat?.started && !animationNumbers()) return Promise.resolve();
		return orig.call(this, origin, text, options);
	};
	wrapped.fbuiWrapped = true;
	iface.createScrollingText = wrapped;
});

/* GM: a creature revived by a Phoenix Down is no longer defeated once it has HP again */
Hooks.on('updateActor', (actor) => {
	if (game.users.activeGM?.isSelf) onReviveUpdate(actor);
});

/* Owners clear their Surrender/Sacrifice choice once the character is back on their feet */
Hooks.on('updateActor', (actor) => {
	const fallen = actor.getFlag?.(MODULE_ID, 'fallen');
	if (!fallen || !actor.isOwner) return;
	const hp = Number(actor.system?.resources?.hp?.value ?? 0);
	if (hp > 0 && (game.user.isGM ? game.users.activeGM?.isSelf : true)) actor.unsetFlag(MODULE_ID, 'fallen');
});

/* ------------------------------------------------------------------ */
/*  Buttons to open it                                                 */
/* ------------------------------------------------------------------ */

Hooks.on('getSceneControlButtons', (controls) => {
	try {
		const tokens = controls.tokens ?? controls.token;
		if (tokens?.tools && !Array.isArray(tokens.tools)) {
			tokens.tools.fbuiToggle = { name: 'fbuiToggle', title: 'Battle UI (Shift+B)', icon: 'fa-solid fa-gamepad', button: true, order: 50, visible: true, onChange: () => api.toggle() };
		}
	} catch (err) {
		console.warn(`${MODULE_ID} | scene control`, err);
	}
});

Hooks.on('renderCombatTracker', (app, html) => {
	const root = html instanceof HTMLElement ? html : html?.[0];
	if (!root || root.querySelector('.fbui-tracker-btn')) return;
	const header = root.querySelector('.combat-tracker-header, header');
	if (!header) return;
	const btn = document.createElement('button');
	btn.type = 'button';
	btn.className = 'fbui-tracker-btn';
	btn.innerHTML = '<i class="fa-solid fa-gamepad"></i> Battle UI';
	btn.addEventListener('click', () => api.toggle());
	header.append(btn);
});

