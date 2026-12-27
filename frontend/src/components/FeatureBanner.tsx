import { useState } from 'react';
import '../feature-banners.css';

const bannerDescriptions = {
  'mock-interviews': 'Mock interviews. Practice today. Speak with confidence. Role-based interview practice and practical feedback.',
  codelab: 'CodeLab. Write. Run. Get it right. DSA practice in Java, C++ and Python.',
  algotheatre: 'AlgoTheatre. See the logic. Follow every move. Explore algorithms one clear step at a time.',
  'aptitude-arena': 'Aptitude Arena. Think sharper. Go one step ahead. Quant, reasoning and verbal practice.',
  examgrid: 'ExamGrid. One start. Every mind in motion. Scheduled tests, shared starts and live progress.',
  'peer-practice': 'Peer Practice. Good practice. Better conversations. Meet a partner, rehearse together and learn from each other.',
  'ai-assistant': 'AI assistant. Big questions. Clearer next steps. Explore ideas, understand concepts and find your way forward.',
  'resume-analyzer': 'Resume analyzer. Every line. A stronger impression. Review your resume and find ways to improve.',
  'resume-builder': 'Resume builder. Your experience, beautifully structured. Build a professional resume and download your PDF.',
  'career-roadmap': 'Career roadmap. Find your path. Build what is next. Connect your career goal to clear learning milestones.',
  community: 'Community. Share an idea. Start a conversation. Connect with students and grow your learning circle.',
  overview: 'Your workspace. Your next chapter starts right here. Your practice and progress in one SkillNex workspace.',
  profile: 'Profile and settings. Your effort. Your progress. Your activity, achievements and personal space.',
  'about-creator': 'About the creator. Built with purpose. Made for your next step. Shlok Maurya, Creator and Developer of SkillNex.',
  'admin-workspace': 'Admin workspace. A clearer view. A smoother workspace. Manage SkillNex and support your learning community.',
} as const;

/** Landing-page artwork only; working editors, calls and tests keep their full space. */
export function FeatureBanner({ feature }: { feature: keyof typeof bannerDescriptions }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <figure className="feature-banner" data-feature={feature}>
      <img
        src={`/banners/${feature}.png`}
        alt={bannerDescriptions[feature]}
        width={2172}
        height={724}
        fetchPriority="high"
        onError={() => setFailed(true)}
      />
    </figure>
  );
}
