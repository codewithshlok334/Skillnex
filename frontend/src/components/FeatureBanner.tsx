import { useState } from 'react';
import '../feature-banners.css';

const bannerDescriptions = {
  'mock-interviews': 'Mock interviews. Practice out loud. Interview ready. AI interviews with questions and analysis at the end. Illustrated interview preview.',
  codelab: 'CodeLab. Code every day. Get interview-ready. Practice Java, C++ and Python with problems that build skill. Illustrated code editor.',
  algotheatre: 'AlgoTheatre. Watch it sort. Get it instantly. Animated algorithm visualizations for sorting, searching and more. Illustrated graph traversal.',
  'aptitude-arena': 'Aptitude Arena. Sharpen your speed. Beat the clock. MCQs, practice sets and timed mock tests for placements. Illustrated sample question.',
  examgrid: 'ExamGrid. Create a test. See live results. Create or join tests with your class. Illustrated results dashboard.',
  'peer-practice': 'Peer Practice. Practice with peers. Real interview feel. Take turns asking and answering with another student. Illustrated peer interview.',
  'ai-assistant': 'AI assistant. Big questions. Clearer next steps. Explore ideas, understand concepts and find your way forward.',
  'resume-analyzer': 'Resume analyzer. Find the gaps. Fix the resume. Upload your resume and see what to improve, section by section. Illustrated analysis.',
  'resume-builder': 'Resume builder. Build it clean. Download it fast. Create a resume ready to download and apply. Illustrated resume preview.',
  'career-roadmap': 'Career roadmap. One clear path. Step by step. A learning path for your career, so you always know what is next. Illustrated milestones.',
  community: 'Community. Learn together. Grow together. Ask doubts, share resources and prepare with other students. Illustrated conversations.',
  overview: 'Your workspace. Craft your resume. Crack your interview. One workspace for students to prepare, practice and track progress. Illustrated practice ring.',
  profile: 'Profile and settings. Your effort. Your progress. Your activity, achievements and personal space.',
  'about-creator': 'About the creator. Built by a student. For students. SkillNex is created by Shlok Maurya, Creator and Developer.',
  'admin-workspace': 'Admin workspace. A clearer view. A smoother workspace. Manage SkillNex and support your learning community.',
} as const;

/** Landing-page artwork only; working editors, calls and tests keep their full space. */
export function FeatureBanner({ feature }: { feature: keyof typeof bannerDescriptions }) {
  const [failed, setFailed] = useState(false);
  // The uploaded HD set replaces thirteen posters; profile/admin keep their original artwork.
  const uploaded = feature !== 'profile' && feature !== 'admin-workspace';
  if (failed) return null;
  return (
    <figure className="feature-banner" data-feature={feature}>
      <img
        src={`/banners/${feature}.png${uploaded ? '?v=all-banners-hd-v1' : ''}`}
        alt={bannerDescriptions[feature]}
        width={uploaded ? 2956 : 2172}
        height={uploaded ? 988 : 724}
        decoding="async"
        fetchPriority="high"
        onError={() => setFailed(true)}
      />
    </figure>
  );
}
