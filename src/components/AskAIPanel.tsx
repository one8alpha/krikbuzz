import React, { useRef, useState } from 'react';
import { Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react';
import { api } from '../api';

interface AskAIPanelProps {
  matchId: string;
}

interface QAEntry {
  id: string;
  question: string;
  answer: string;
  factsUsed: Record<string, unknown>;
}

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'How many wickets have fallen?',
  'What is the current run rate?',
  'How many runs were scored in the previous over?',
  'Who has taken the most wickets?',
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export const AskAIPanel: React.FC<AskAIPanelProps> = ({ matchId }) => {
  const [question, setQuestion] = useState('');
  const [entries, setEntries] = useState<QAEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speak = (text: string) => {
    if (!speakReplies || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.02;
    window.speechSynthesis.speak(utter);
  };

  const ask = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    setQuestion('');
    try {
      const res = await api.askMatch(matchId, q);
      setEntries((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          question: res.question,
          answer: res.answer,
          factsUsed: res.factsUsed,
        },
        ...prev,
      ]);
      speak(res.answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to answer question right now.');
    } finally {
      setLoading(false);
    }
  };

  const toggleVoice = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice recognition is not supported in this browser.');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setQuestion(transcript);
        void ask(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setError(null);
    setListening(true);
    rec.start();
  };

  return (
    <section className="rounded-xl border border-[#1E3252] bg-[#0D192E] p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F4F7FB]">Ask the Match</h2>
          <p className="mt-1 text-sm text-[#98ABC4]">
            Answers are strictly grounded in verified match database statistics — no invented numbers.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const next = !speakReplies;
            setSpeakReplies(next);
            if (!next && 'speechSynthesis' in window) window.speechSynthesis.cancel();
          }}
          className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            speakReplies
              ? 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
              : 'border-[#1E3252] bg-[#07101F] text-[#C7D4E5] hover:border-[#2F4A73]'
          }`}
        >
          {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          {speakReplies ? 'Voice On' : 'Read Aloud'}
        </button>
      </div>

      {/* Quick question triggers */}
      <div className="mt-5 flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void ask(q)}
            disabled={loading}
            className="rounded-md border border-[#1E3252] bg-[#07101F] px-3 py-1.5 text-xs font-medium text-[#C7D4E5] hover:border-[#00E676] hover:text-[#00E676] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
        className="mt-4 flex items-center gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={400}
          placeholder="Ask about top scorer, wickets, run rate, previous over, extras..."
          className="min-w-0 flex-1 rounded-md border border-[#1E3252] bg-[#07101F] px-3.5 py-2.5 text-sm text-[#F4F7FB] placeholder-[#5B708E] focus:border-[#00E676] focus:outline-none"
        />
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
          className={`inline-flex h-[42px] w-[42px] items-center justify-center rounded-md border transition-colors cursor-pointer shrink-0 ${
            listening
              ? 'border-[#FF4D6A] bg-[#FF4D6A]/20 text-[#FF8EA1]'
              : 'border-[#1E3252] bg-[#07101F] text-[#C7D4E5] hover:border-[#00E676] hover:text-[#00E676]'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="inline-flex h-[42px] items-center gap-1.5 rounded-md bg-[#00E676] px-4 text-sm font-semibold text-[#07101F] hover:bg-[#00C864] disabled:opacity-50 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Send className="h-4 w-4" />
          <span>{loading ? 'Checking...' : 'Ask'}</span>
        </button>
      </form>

      {listening && (
        <p className="mt-2 text-xs text-[#00E676]">Listening for your question...</p>
      )}
      {error && (
        <div className="mt-3 rounded-md border border-[#FF4D6A]/40 bg-[#FF4D6A]/10 px-3 py-2 text-xs text-[#FF8EA1]">
          {error}
        </div>
      )}

      <div className="mt-6 space-y-4">
        {entries.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#1E3252] px-5 py-8 text-center text-sm text-[#98ABC4]">
            Try one of the quick questions above or tap the microphone to ask using your voice.
          </div>
        ) : (
          entries.map((entry) => (
            <article key={entry.id} className="rounded-lg border border-[#1E3252] bg-[#07101F] p-4">
              <p className="text-xs font-medium text-[#98ABC4]">{entry.question}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-[#F4F7FB]">{entry.answer}</p>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#1E3252]/70 pt-2.5 font-mono text-[11px] text-[#98ABC4] tabular-nums">
                {Boolean(entry.factsUsed.score) && <span>Score: {String(entry.factsUsed.score)}</span>}
                {entry.factsUsed.runRate !== null && entry.factsUsed.runRate !== undefined && (
                  <span>CRR: {String(entry.factsUsed.runRate)}</span>
                )}
                {Boolean(entry.factsUsed.topScorer) && <span>Top: {String(entry.factsUsed.topScorer)}</span>}
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
};
