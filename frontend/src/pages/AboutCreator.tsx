import { PageTitle } from '../components/Common';
import { CreatorCard } from '../components/CreatorCard';
import { FeatureBanner } from '../components/FeatureBanner';

export function AboutCreator() {
  return <div className="about-creator-page">
    <FeatureBanner feature="about-creator" />
    <PageTitle eyebrow="BEHIND THE WORKSPACE" title="About Creator" description="Meet the person building SkillNex." />
    <CreatorCard />
  </div>;
}
