import { ArrowRight, BookOpen, Compass, MessageCircle, Sparkles } from 'lucide-react';
import { FeatureBanner } from './FeatureBanner';
import '../assistant-hero.css';

type AssistantHeroProps = { onStart?: () => void };

/** An introduction to a new chat; the conversation on the right is illustrative. */
export function AssistantHero({ onStart }: AssistantHeroProps) {
  return (
    <div className="assistant-responsive-banner">
      <div className="assistant-upload-banner">
        <FeatureBanner feature="ai-assistant" />
        <div className="assistant-upload-actions">
          <p>Example conversation</p>
          {onStart && (
            <button className="assistant-hero-start" type="button" onClick={onStart}>
              Start a conversation <ArrowRight size={17} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    <section className="assistant-hero" aria-labelledby="assistant-hero-title">
      <div className="assistant-hero-copy">
        <div className="assistant-hero-brand">
          <img src="/brand/skillnex-mark.png" alt="" width="43" height="47" />
          <span>SkillNex</span>
        </div>
        <span className="assistant-hero-pill">AI ASSISTANT</span>
        <h2 id="assistant-hero-title" className="assistant-hero-title">
          <span>Big questions.</span>
          <span>Clearer next steps.</span>
        </h2>
        <p className="assistant-hero-description">
          Explore ideas. Understand concepts. Find your way forward.
        </p>
        <div className="assistant-hero-topics" aria-label="Ask, learn and grow">
          <span><MessageCircle size={14} aria-hidden="true" />Ask</span>
          <span><BookOpen size={14} aria-hidden="true" />Learn</span>
          <span><Compass size={14} aria-hidden="true" />Grow</span>
        </div>
        <p className="assistant-hero-languages">English <span aria-hidden="true">·</span> Hindi <span aria-hidden="true">·</span> Hinglish</p>
        {onStart && (
          <button className="assistant-hero-start" type="button" onClick={onStart}>
            Start a conversation <ArrowRight size={17} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="assistant-hero-conversation" aria-hidden="true">
        <div className="assistant-hero-chat-header">
          <span className="assistant-hero-chat-brand"><Sparkles size={17} />SkillNex AI</span>
          <span className="assistant-hero-example">Example conversation</span>
        </div>
        <div className="assistant-hero-chat-body">
          <div className="assistant-hero-question">
            <span className="assistant-hero-message-label">YOU</span>
            <p>Explain recursion in simple terms.</p>
          </div>
          <div className="assistant-hero-answer">
            <span className="assistant-hero-message-label"><Sparkles size={13} />SKILLNEX</span>
            <p>Recursion is when a function calls itself to solve a smaller version of a problem.</p>
            <p>A <strong>base case</strong> tells it when to stop.</p>
          </div>
          <div className="assistant-hero-chat-note"><BookOpen size={14} />One idea at a time.</div>
        </div>
      </div>
    </section>
    </div>
  );
}
