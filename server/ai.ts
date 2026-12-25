import { GoogleGenAI } from '@google/genai';
import type { BallEventRecord } from './types.ts';
import type { VerifiedMatchFacts } from './cricket-logic.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(idiot|moron|stupid|bastard|asshole|fuck\w*|shit\w*|bitch\w*|slur|kill\s+yourself|die\s+loser|racist|hate\s+speech|dick\w*|cunt\w*)\b/i,
  /(.)\1{9,}/i, // extreme character spam
];

export function localModerateText(text: string): { allowed: boolean; reason?: string } {
  const cleaned = text.trim();
  if (!cleaned) {
    return { allowed: false, reason: 'Message cannot be empty.' };
  }
  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(cleaned)) {
      return { allowed: false, reason: 'Message rejected by moderation filter for abusive or inappropriate language.' };
    }
  }
  return { allowed: true };
}

export async function moderateChatMessage(
  text: string,
): Promise<{ allowed: boolean; reason?: string; source: 'gemini' | 'fallback' }> {
  // Always apply fast local check first
  const local = localModerateText(text);
  if (!local.allowed) {
    return { ...local, source: 'fallback' };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return { allowed: true, source: 'fallback' };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a strict live sports fan chat moderator. Classify whether the user message contains hate speech, slurs, harassment, threats, explicit abuse, or spam. Mild cricket banter or cheering ("great shot", "oh no dropped catch") is ALLOWED. Return JSON only.',
      input: `Moderate this fan chat message: ${JSON.stringify(text)}`,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            allowed: { type: 'boolean' },
            reason: { type: 'string' },
          },
          required: ['allowed'],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) return { allowed: true, source: 'fallback' };
    const parsed = JSON.parse(raw) as { allowed: boolean; reason?: string };
    return {
      allowed: Boolean(parsed.allowed),
      reason: parsed.allowed ? undefined : parsed.reason || 'Message flagged as inappropriate for fan chat.',
      source: 'gemini',
    };
  } catch {
    return { allowed: true, source: 'fallback' };
  }
}

export function fallbackCommentary(ball: BallEventRecord): string {
  const { batterName, bowlerName, runsOffBat, extraRuns, extraType, isWicket, wicketType, overNumber, ballInOver } = ball;
  const tag = `${overNumber - 1}.${ballInOver}`;

  if (isWicket) {
    const kind = wicketType || 'out';
    const variants = [
      `WICKET! ${bowlerName} strikes at ${tag} — ${batterName} is dismissed (${kind}). Huge moment in the innings.`,
      `Breakthrough! ${batterName} departs (${kind}) off ${bowlerName}. The bowling side erupts.`,
      `Gone! ${bowlerName} gets the crucial scalp of ${batterName} (${kind}). Momentum shifts sharply.`,
    ];
    return variants[ball.seq % variants.length];
  }
  if (extraType === 'wide') {
    return `Wide ball from ${bowlerName}, drifting past the tramline. ${extraRuns} extra run${extraRuns > 1 ? 's' : ''} added.`;
  }
  if (extraType === 'noball') {
    return runsOffBat > 0
      ? `No-ball! ${bowlerName} oversteps and ${batterName} cashes in for ${runsOffBat} run${runsOffBat > 1 ? 's' : ''} off the bat.`
      : `No-ball called against ${bowlerName} for overstepping. Extra run awarded and free hit coming up.`;
  }
  if (extraType === 'bye') {
    return `Beats everyone and sneaks through for ${extraRuns} bye${extraRuns > 1 ? 's' : ''}.`;
  }
  if (extraType === 'legbye') {
    return `Deflected off the pad, ${batterName} scampers across for ${extraRuns} leg-bye${extraRuns > 1 ? 's' : ''}.`;
  }
  if (runsOffBat === 6) {
    const variants = [
      `SIX! ${batterName} launches ${bowlerName} deep into the stands with awesome timing.`,
      `Maximum! Clean swing from ${batterName} clears the rope comfortably off ${bowlerName}.`,
      `Launched! ${batterName} sends that delivery from ${bowlerName} soaring over the boundary for six.`,
    ];
    return variants[ball.seq % variants.length];
  }
  if (runsOffBat === 4) {
    const variants = [
      `FOUR! Beautifully timed by ${batterName}, finding the gap against ${bowlerName}.`,
      `Cracked to the boundary! ${batterName} picks up four crisp runs off ${bowlerName}.`,
      `Shot! ${batterName} leans into the delivery from ${bowlerName} and threads it to the fence.`,
    ];
    return variants[ball.seq % variants.length];
  }
  if (runsOffBat === 3) {
    return `Superb placement by ${batterName} off ${bowlerName} — the batters push hard and run three.`;
  }
  if (runsOffBat === 2) {
    return `Punched into open grass by ${batterName}; comfortable pair of runs taken off ${bowlerName}.`;
  }
  if (runsOffBat === 1) {
    return `${batterName} works ${bowlerName} into the gap and rotates the strike with a smart single.`;
  }
  const dotVariants = [
    `Dot ball. Tight line and length from ${bowlerName}, keeping ${batterName} quiet.`,
    `Good delivery by ${bowlerName}. ${batterName} defends solidly with no run.`,
    `Watchful play from ${batterName}; ${bowlerName} builds pressure with a dot.`,
  ];
  return dotVariants[ball.seq % dotVariants.length];
}

export async function generateBallCommentary(
  ball: BallEventRecord,
): Promise<{ text: string; source: 'gemini' | 'fallback' }> {
  const ai = getGeminiClient();
  if (!ai) {
    return { text: fallbackCommentary(ball), source: 'fallback' };
  }

  try {
    const deliveryFact = {
      over: ball.overNumber,
      ballInOver: ball.ballInOver,
      batter: ball.batterName,
      bowler: ball.bowlerName,
      runsOffBat: ball.runsOffBat,
      extraType: ball.extraType,
      extraRuns: ball.extraRuns,
      totalRuns: ball.totalRuns,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      eventLabel: ball.eventLabel,
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a crisp TV cricket commentator. Write ONE vivid broadcast commentary sentence (max 22 words) strictly from the provided delivery JSON. NEVER invent scores, career stats, stadium weather, or players not in the JSON.',
      input: `Delivery data: ${JSON.stringify(deliveryFact)}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) return { text: fallbackCommentary(ball), source: 'fallback' };
    return { text: text.replace(/^"|"$/g, ''), source: 'gemini' };
  } catch {
    return { text: fallbackCommentary(ball), source: 'fallback' };
  }
}

export function fallbackGroundedAnswer(question: string, facts: VerifiedMatchFacts): string {
  const q = question.toLowerCase();
  const ci = facts.currentInnings;

  if (!ci || facts.totalBallsRecorded === 0) {
    return 'No deliveries have been recorded for this match yet, so live statistics are currently unavailable.';
  }

  if (q.includes('top scorer') || q.includes('most runs') || q.includes('highest score') || q.includes('leading batter')) {
    if (!facts.topScorer) return 'No batting statistics are available yet.';
    const t = facts.topScorer;
    return `${t.name} is the current top scorer with ${t.runs} run${t.runs === 1 ? '' : 's'} off ${t.balls} ball${t.balls === 1 ? '' : 's'} (${t.fours} fours, ${t.sixes} sixes, strike rate ${t.strikeRate}).`;
  }

  if (q.includes('most wicket') || q.includes('top bowler') || q.includes('leading wicket')) {
    if (!facts.topWicketTaker || facts.topWicketTaker.wickets === 0) {
      return facts.topWicketTaker
        ? `No wickets have been taken yet in this innings. ${facts.topWicketTaker.name} currently has the best economy (${facts.topWicketTaker.economy} in ${facts.topWicketTaker.overs} overs).`
        : 'No bowling statistics are available yet.';
    }
    const b = facts.topWicketTaker;
    return `${b.name} has taken the most wickets with ${b.wickets} wicket${b.wickets === 1 ? '' : 's'} for ${b.runs} run${b.runs === 1 ? '' : 's'} in ${b.overs} overs (economy ${b.economy}).`;
  }

  if (q.includes('wicket')) {
    return `${ci.wickets} wicket${ci.wickets === 1 ? '' : 's'} ha${ci.wickets === 1 ? 's' : 've'} fallen so far in ${ci.battingTeam}'s innings (${ci.totalRuns}/${ci.wickets} in ${ci.overs} overs).`;
  }

  if (q.includes('run rate') || q.includes('crr') || q.includes('scoring rate')) {
    return `The current run rate for ${ci.battingTeam} is ${ci.runRate} runs per over (${ci.totalRuns}/${ci.wickets} in ${ci.overs} overs).`;
  }

  if (q.includes('previous over') || q.includes('last over') || q.includes('recent over')) {
    const target = facts.previousOver ?? facts.latestOver;
    if (!target) return 'No completed over is available yet.';
    return `Over ${target.overNumber} produced ${target.runs} run${target.runs === 1 ? '' : 's'} and ${target.wickets} wicket${target.wickets === 1 ? '' : 's'} (${target.labels.join(', ')}).`;
  }

  if (q.includes('extra') || q.includes('wide') || q.includes('no ball') || q.includes('no-ball')) {
    const totalExtras = ci.extras.wides + ci.extras.noballs + ci.extras.byes + ci.extras.legbyes;
    return `Extras in this innings total ${totalExtras}: ${ci.extras.wides} wides, ${ci.extras.noballs} no-balls, ${ci.extras.byes} byes, and ${ci.extras.legbyes} leg-byes.`;
  }

  if (q.includes('target') || q.includes('need to win') || q.includes('chase')) {
    if (facts.targetRuns === null) {
      return `No target has been set yet — ${ci.battingTeam} are batting first (${ci.totalRuns}/${ci.wickets} in ${ci.overs} overs).`;
    }
    const needed = Math.max(0, facts.targetRuns - ci.totalRuns);
    return `${ci.battingTeam} are chasing a target of ${facts.targetRuns} and currently need ${needed} more run${needed === 1 ? '' : 's'}.`;
  }

  if (q.includes('score') || q.includes('status') || q.includes('who is winning')) {
    const extraTarget = facts.targetRuns !== null ? ` Target: ${facts.targetRuns}.` : '';
    return `${ci.battingTeam} are ${ci.totalRuns}/${ci.wickets} after ${ci.overs} overs (CRR ${ci.runRate}) against ${ci.bowlingTeam}.${extraTarget}`;
  }

  return `Based on recorded match data: ${ci.battingTeam} are ${ci.totalRuns}/${ci.wickets} in ${ci.overs} overs (CRR ${ci.runRate}).${facts.topScorer ? ` Top scorer: ${facts.topScorer.name} (${facts.topScorer.runs} off ${facts.topScorer.balls}).` : ''} I can answer questions about the score, wickets, run rate, top scorer, top bowler, extras, target, or previous over — specific historical data outside this match database is unavailable.`;
}

export async function answerMatchQuestion(
  question: string,
  facts: VerifiedMatchFacts,
): Promise<{ answer: string; source: 'gemini' | 'fallback'; factsUsed: Record<string, unknown> }> {
  const factsSummary = {
    score: facts.currentInnings
      ? `${facts.currentInnings.battingTeam} ${facts.currentInnings.totalRuns}/${facts.currentInnings.wickets} (${facts.currentInnings.overs} ov)`
      : null,
    runRate: facts.currentInnings?.runRate ?? null,
    wickets: facts.currentInnings?.wickets ?? null,
    topScorer: facts.topScorer ? `${facts.topScorer.name} (${facts.topScorer.runs} off ${facts.topScorer.balls})` : null,
    topWicketTaker: facts.topWicketTaker
      ? `${facts.topWicketTaker.name} (${facts.topWicketTaker.wickets}/${facts.topWicketTaker.runs})`
      : null,
    previousOver: facts.previousOver ? `Over ${facts.previousOver.overNumber}: ${facts.previousOver.runs} runs` : null,
  };

  const ai = getGeminiClient();
  if (!ai) {
    return {
      answer: fallbackGroundedAnswer(question, facts),
      source: 'fallback',
      factsUsed: factsSummary,
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are the Krikbuzz Live match analyst. Answer the fan question ONLY using the verified database JSON supplied. NEVER invent, guess, or extrapolate any statistics, player records, weather, or events not present in the JSON. If the JSON does not contain the answer, clearly state that this information is unavailable in the match database. Keep responses concise (1-3 sentences).',
      input: `Verified match database stats:\n${JSON.stringify(facts, null, 2)}\n\nFan question: ${question}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      return {
        answer: fallbackGroundedAnswer(question, facts),
        source: 'fallback',
        factsUsed: factsSummary,
      };
    }

    return { answer, source: 'gemini', factsUsed: factsSummary };
  } catch {
    return {
      answer: fallbackGroundedAnswer(question, facts),
      source: 'fallback',
      factsUsed: factsSummary,
    };
  }
}

export async function generateInningsSummary(
  facts: VerifiedMatchFacts,
): Promise<{ summaryText: string; highlights: string[]; source: 'gemini' | 'fallback' }> {
  const ci = facts.currentInnings;
  const fallbackHighlights = [
    ci
      ? `${ci.battingTeam} posted ${ci.totalRuns}/${ci.wickets} in ${ci.overs} overs at a run rate of ${ci.runRate}.`
      : 'Innings data is still being compiled.',
    facts.topScorer
      ? `Top batting effort: ${facts.topScorer.name} scored ${facts.topScorer.runs} off ${facts.topScorer.balls} balls (SR ${facts.topScorer.strikeRate}).`
      : 'No batting standout recorded yet.',
    facts.topWicketTaker
      ? `Bowling spearhead: ${facts.topWicketTaker.name} returned ${facts.topWicketTaker.wickets}/${facts.topWicketTaker.runs} in ${facts.topWicketTaker.overs} overs.`
      : 'No bowling standout recorded yet.',
  ];
  const fallbackText = ci
    ? `${ci.battingTeam} reached ${ci.totalRuns}/${ci.wickets} after ${ci.overs} overs against ${ci.bowlingTeam}, scoring at ${ci.runRate} runs per over.`
    : 'Not enough deliveries recorded yet for an innings summary.';

  const ai = getGeminiClient();
  if (!ai || !ci || facts.totalBallsRecorded === 0) {
    return { summaryText: fallbackText, highlights: fallbackHighlights, source: 'fallback' };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a cricket broadcast producer. Produce a brief innings summary and EXACTLY 3 crisp highlight bullets strictly from the verified database JSON. Never invent numbers or facts.',
      input: JSON.stringify(facts),
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summaryText: { type: 'string' },
            highlights: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['summaryText', 'highlights'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
      summaryText?: string;
      highlights?: string[];
    };
    const highlights = Array.isArray(parsed.highlights) && parsed.highlights.length >= 3
      ? parsed.highlights.slice(0, 3)
      : fallbackHighlights;
    return {
      summaryText: parsed.summaryText?.trim() || fallbackText,
      highlights,
      source: 'gemini',
    };
  } catch {
    return { summaryText: fallbackText, highlights: fallbackHighlights, source: 'fallback' };
  }
}
