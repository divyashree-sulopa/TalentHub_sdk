/**
 * Verified HirePool Platform Knowledge & Grounded Responses
 *
 * Strictly grounded in inspected HirePool public website pages (`hirepool.ai`),
 * Privacy Policy (`/privacy`), Terms of Service (`/terms`), Pricing (`/pricing`),
 * Features (`/features`), and verified backend API capabilities.
 */

/**
 * Website links the assistant may show. Local-only for now: they point at the
 * local HirePool website unless HIREPOOL_PUBLIC_SITE_URL is set (e.g. when the
 * production site is approved for use).
 */
function resolvePublicSiteBase(env = process.env) {
  try {
    const url = new URL(env.HIREPOOL_PUBLIC_SITE_URL || 'http://localhost:3000');
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.origin;
  } catch {}
  return 'http://localhost:3000';
}

const PUBLIC_SITE_BASE = resolvePublicSiteBase();

export const HIREPOOL_PUBLIC_URLS = Object.freeze({
  home: PUBLIC_SITE_BASE,
  features: `${PUBLIC_SITE_BASE}/features`,
  pricing: `${PUBLIC_SITE_BASE}/pricing`,
  enterprise: `${PUBLIC_SITE_BASE}/enterprise`,
  partners: `${PUBLIC_SITE_BASE}/partners`,
  privacy: `${PUBLIC_SITE_BASE}/privacy`,
  terms: `${PUBLIC_SITE_BASE}/terms`,
  contact: `${PUBLIC_SITE_BASE}/contact`,
  email: 'hi@hirepool.ai'
});

export const HIREPOOL_PUBLIC_TOPICS = Object.freeze({
  PRICING: 'pricing',
  PRIVACY: 'privacy',
  TERMS: 'terms',
  FRESHERS: 'freshers',
  WORK_MODES: 'work_modes',
  EXPERIENCED: 'experienced',
  MATCHING: 'matching',
  MULTI_APPLY: 'multi_apply',
  PROFILE_COMPLETION: 'profile_completion',
  PLATFORM: 'platform'
});

/**
 * Fixed reply for pricing questions. Pricing is not finalised and differs for
 * individuals, so the assistant never quotes plans or prices.
 */
export const HIREPOOL_PRICING_REDIRECT_RESPONSE =
  `Great question! HirePool's plans depend on how you'll use the platform, so our team shares pricing directly rather than through this chat. Reach out at ${HIREPOOL_PUBLIC_URLS.email} or ${HIREPOOL_PUBLIC_URLS.contact} and they'll recommend the right option for you.\n\nIn the meantime, I'm happy to explain how HirePool works or help you sign up.`;

/**
 * Concise, verified system-prompt knowledge block injected for all HirePool turns.
 */
export const HIREPOOL_GROUNDED_KNOWLEDGE_PROMPT = `[VERIFIED HIREPOOL PLATFORM CAPABILITIES]
- Official site & contact: ${HIREPOOL_PUBLIC_URLS.home} | Features: ${HIREPOOL_PUBLIC_URLS.features} | Contact: ${HIREPOOL_PUBLIC_URLS.contact} | Privacy Policy: ${HIREPOOL_PUBLIC_URLS.privacy} | Terms of Service: ${HIREPOOL_PUBLIC_URLS.terms} | Contact email: ${HIREPOOL_PUBLIC_URLS.email}.
- Accounts & Roles: HirePool supports three account types — Candidates (job seekers), Companies / Employers (hiring & posting jobs), and Consultancies / Agencies (staffing partners managing bench candidates & placements).
- Freshers & Experience Levels: Supported. Candidate profiles support 0+ years of experience (0–50), and jobs span entry-level (suitable for freshers and recent graduates where employers post entry roles), mid, senior, lead, and executive roles.
- Work Modes & Job Types: Job search supports filtering by remote, hybrid, and onsite work modes, as well as full-time, contract, and contract-to-hire employment types, skills, locations, experience level, and salary range.
- AI Job Matching: Evaluates candidate profile skills, experience, location, work preferences, and education against job requirements to generate match scores once signed in with a completed profile.
- Applying to Multiple Jobs: Candidates can apply to multiple different active openings using one profile; duplicate applications to the same job are prevented.
- Profile Completion: Completed right after email verification during signup or updated anytime once signed in (e.g., name/company/agency, location, title/industry, experience, and skills).

[VERIFIED HIREPOOL FOR STAFFING AGENCIES / CONSULTANCIES]
- Account and business type: agencies sign up for the Consultancy account and choose ONE business type for it during signup:
  - Recruitment Agency (recruitment consultancy): sources candidates from the market and introduces them; the candidates are not its employees, and once hired they join the company's own payroll (permanent / direct hire). It earns a one-time placement fee. A freelance recruiter is a one-person recruitment consultancy.
  - Staffing Agency: the candidates are its own employees on its own payroll (its bench), placed with companies on contract assignments, often at the client's location. It bills monthly (timesheets, invoices), and can accept or decline contract extensions.
  How to tell: who employs the candidate after placement decides it. Client's payroll = Recruitment Agency; the agency's payroll = Staffing Agency. "Permanent positions" points to Recruitment Agency; "our employees on contract" points to Staffing Agency.
- Doing both: an account has one business type. A firm that both sources external candidates for permanent hires and deploys its own employees on contract should not be told one account covers both; say the HirePool team can advise on the right setup (point to the contact page or email).
- Bench tracking (employee ID, bench status, deployment) is for Staffing Agency accounts; a Recruitment Agency keeps a pool of sourced candidates.
- Signing up (in this chat or with the Sign up button): choose Consultancy, accept the User Agreement, enter name, email and password, verify the email, then add the agency profile: name, business type (Recruitment Agency or Staffing Agency), industries served, head office city and a contact person (logo, website, size and description are optional). No documents are needed to sign up. Bank / payment details for payouts are added later in the dashboard when placements are billed.
- Before having clients or candidates: companies post their jobs on HirePool, so an agency does not need its own clients to start, and candidates can be added any time after signing up.
- Team: the account owner can invite colleagues by email with roles (admin, hiring manager, recruiter, member), so several recruiters work in one agency account.
- Help with onboarding: this chat can walk the visitor through signup step by step; for anything else the HirePool team is reachable through the contact page and email listed above.
- Candidate pool: add candidates one at a time (upload a resume and HirePool fills in the details from it, then review), or bulk-upload many resumes at once as a ZIP file. Candidate details (skills, experience, education, certifications, resume) can be edited anytime.
- Bulk upload: one ZIP file of PDF or Word resumes, up to 500 MB, so dozens or hundreds of resumes at once (50 is fine). It is processed in the background with progress shown, duplicates are detected and skipped, and uploaded candidates start as available.
- Bench (staffing): each bench candidate can carry an employee ID and a bench status the agency sets: available, on assignment, or notice period (with an availability date and notice period). HirePool changes it to deployed when the candidate is placed and back to available when they are released. The candidate list can be filtered by bench status, and the dashboard shows how many candidates are available. AI matching against a job shows which pool candidates fit; the agency chooses whom to submit (for example only available ones). Candidates already hired permanently cannot be submitted again.
- After selection: the company sends an offer, then the contract, background verification, onboarding and joining follow, all tracked under the agency's Placements. For contract staffing there are monthly timesheets and invoices, check-ins, and extension requests the agency can accept or decline; a company can also convert a contract placement to permanent.
- Finding jobs: active jobs posted by companies on HirePool appear in the agency dashboard, each with the rate available to agencies. AI matching shows which candidates in the pool fit a job, with a match score.
- Use Indian / general terms; do not use US-only terms such as "W-2".
- Submitting: submit one or several pool candidates to a job, with a cover note and proposed compensation. The same candidate can be submitted to different jobs, but only once per job (a second submission to the same job is refused). Jobs from many different companies can be worked on at the same time.
- Rates: for each job an agency can submit up to 5 candidates at the rate shown. To submit more, or to ask for a different rate, the agency requests a rate for that job; HirePool reviews it (accept, counter or decline), and submissions for that job wait until the rate is agreed.
- Tracking: the agency's submissions list shows each candidate's status as the company moves them through screening, AI interview, technical and HR rounds, shortlisted, offer extended, on hold or rejected. Placements and statistics are in the dashboard.
- Earning: agencies earn when their candidates are placed, at the rate agreed with HirePool for that job. Contracts, invoices and payments for placements are handled through HirePool, not negotiated directly with the hiring company. Do not quote percentages, fees or commissions; for commercial details, point to the HirePool team (see PRICING POLICY).
- Do NOT claim features not listed here for agencies (for example instant shortlist notifications, one-click submission or one-click status toggles, priority matching for available candidates, direct fee negotiation with companies, or interview scheduling by the agency).

[PRICING POLICY]
- HirePool pricing and subscription plans are not shared through this assistant. Do NOT quote prices, plan names, free tiers or free-of-charge claims, trial periods, discounts, billing, payment methods, or cancellation terms, and never guess them.
- For any pricing, plan, cost, trial, or billing question, say the HirePool team will share the right option and point the user to ${HIREPOOL_PUBLIC_URLS.contact} or ${HIREPOOL_PUBLIC_URLS.email}.

[VERIFIED HIREPOOL PRIVACY POLICY (${HIREPOOL_PUBLIC_URLS.privacy}, Updated March 2026)]
- Personal info collected: Contact info (name, email, phone), professional details (resume, work history, skills, education), credentials, company details, AI interview video recordings, and assessment responses/results.
- Automatic data collected: Browser/device info, IP/location data, usage analytics, and cookies/similar tracking technologies.
- How it is used & shared: Used to provide and improve HirePool, match candidates to jobs, evaluate AI interviews, support recruiter communication and notifications, prevent fraud, and meet legal obligations. Shared with potential employers, authorized staffing consultancies, service providers, or when required by law/business transfers.
- Security, Retention & Rights: Encryption in transit and at rest, access controls/authentication, security audits, and staff training. Candidate profiles and application data are typically retained for 2 years after last activity before anonymization or deletion. Users can request access, correction, deletion, restriction/objection, portability, or withdraw consent; platform is not intended for users under 18. Privacy inquiries: ${HIREPOOL_PUBLIC_URLS.email}.

[VERIFIED HIREPOOL TERMS OF SERVICE (${HIREPOOL_PUBLIC_URLS.terms}, Updated March 2026)]
- Covers acceptance of Terms, AI recruitment platform scope, account registration/security across Candidates/Recruiters/Consultancies, acceptable conduct (accurate info; no unauthorized scraping, spam, tampering, or unlawful use), and IP (users retain ownership of their resumes/profiles while granting HirePool a license to operate the service).
- AI Features Disclosure: AI match recommendations and interview evaluations are assistive suggestions, not guarantees; human recruiters make final hiring decisions.
- Subscriptions & Legal: Paid plans auto-renew unless cancelled prior to renewal. Users can delete their account via settings. Provided "as is" / "as available" without guaranteed employment or hiring outcomes; governed by the laws of Singapore with disputes resolved via good-faith negotiation or binding arbitration in Singapore. Legal inquiries: ${HIREPOOL_PUBLIC_URLS.email}.

[GROUNDING & BOUNDARY RULES]
- Privacy Policy, Terms of Service, freshers/entry-level support, experienced roles, remote/hybrid/onsite jobs, AI matching, and role capabilities are ALL IN-SCOPE HirePool questions — answer them directly and accurately using ONLY the verified facts above.
- Pricing questions are in scope but must follow the PRICING POLICY above.
- NEVER emit fake credentials, private account data, or unverified live job listings when unauthenticated.`;

/**
 * Identify a primary public HirePool FAQ topic for grounded fallback recovery.
 *
 * @param {string} message
 * @returns {string|null}
 */
export function detectHirePoolPublicTopic(message) {
  const text = String(message || '').replace(/[\u2018\u2019]/g, "'").trim();
  if (!text) return null;

  if (/\b(?:privacy(?:\s+policy)?|data\s+(?:protection|privacy|retention|sharing)|cookies?|gdpr|how\s+(?:does|do)\s+(?:hirepool|you)\s+(?:use|store|protect|handle|retain)\s+(?:my\s+)?(?:data|personal\s+information))\b/i.test(text)) {
    return HIREPOOL_PUBLIC_TOPICS.PRIVACY;
  }

  if (/\b(?:terms\s+of\s+(?:service|use)|tos|terms\s+and\s+conditions|user\s+agreement|governing\s+law|legal\s+terms)\b/i.test(text) ||
      /^\s*terms\.?\s*$/i.test(text)) {
    return HIREPOOL_PUBLIC_TOPICS.TERMS;
  }

  if (/\b(?:pricing|prices?|priced|how\s+much|costs?|charges?|fees?|subscriptions?|billing|free\s+trial|trial\s+period|payment\s+methods?|(?:paid|premium|pricing|subscription|enterprise|business|monthly|annual|yearly)\s+plans?|plans?\s+(?:and|&)\s+pricing|cancel\s+(?:my\s+)?subscription|is\s+(?:hirepool|it|this(?:\s+platform)?)\s+free|(?:hirepool|your)\s+plans?)\b/i.test(text)) {
    return HIREPOOL_PUBLIC_TOPICS.PRICING;
  }

  if (/\b(?:freshers?|fresh\s+graduates?|entry[\s-]*level|zero\s+experience|0\s+years)\b/i.test(text)) {
    return HIREPOOL_PUBLIC_TOPICS.FRESHERS;
  }

  if (/\b(?:remote|hybrid|onsite|on[\s-]*site|work\s+from\s+home)\b/i.test(text) &&
      !/\bmy\s+(?:matching|applied|saved)\b/i.test(text)) {
    return HIREPOOL_PUBLIC_TOPICS.WORK_MODES;
  }

  if (/\b(?:experienced(?:\s+professionals?)?|mid[\s-]*level|senior|lead|executive)\b/i.test(text)) {
    return HIREPOOL_PUBLIC_TOPICS.EXPERIENCED;
  }

  if (/\b(?:how\s+(?:does|do)\s+(?:ai\s+)?(?:job\s+)?matching\s+work|ai\s+(?:job\s+)?matching)\b/i.test(text)) {
    return HIREPOOL_PUBLIC_TOPICS.MATCHING;
  }

  if (/\b(?:can\s+i|how\s+(?:do|can)\s+i)\s+apply(?:\s+for|\s+to)?\s+multiple\s+jobs\b/i.test(text)) {
    return HIREPOOL_PUBLIC_TOPICS.MULTI_APPLY;
  }

  if (/\bhow\s+(?:do|can|should|to)\s+(?:i\s+)?(?:complete|finish|fill(?:\s+out)?|update|improve|build)\s+(?:a\s+|an\s+|my\s+)?(?:candidate\s+|company\s+|consultancy\s+)?profile\b/i.test(text)) {
    return HIREPOOL_PUBLIC_TOPICS.PROFILE_COMPLETION;
  }

  if (/\b(?:what(?:'s| is)\s+hirepool|how\s+(?:does|do)\s+hirepool\s+work|what\s+can\s+you\s+do|what\s+features)\b/i.test(text)) {
    return HIREPOOL_PUBLIC_TOPICS.PLATFORM;
  }

  return null;
}

/**
 * True when the visitor is asking about HirePool's pricing. Instructions that
 * set the user's own values (for example "Set commission structure to 15% flat
 * fee" while editing an agency profile) are not pricing questions.
 *
 * @param {string} message
 * @returns {boolean}
 */
export function isHirePoolPricingQuestion(message) {
  const text = String(message || '').trim();
  if (detectHirePoolPublicTopic(text) !== HIREPOOL_PUBLIC_TOPICS.PRICING) return false;
  if (/^\s*(?:please\s+)?(?:set|update|change|add|edit|make|use|put|remove|enter|save|record|replace|my)\b/i.test(text)) {
    return false;
  }
  return true;
}

/**
 * Return a verified, concise Markdown response for an in-scope HirePool FAQ topic
 * if a language model erroneously refuses an in-scope informational question.
 *
 * @param {string|null} topic
 * @returns {string|null}
 */
export function getHirePoolGroundedFaqResponse(topic) {
  switch (topic) {
    case HIREPOOL_PUBLIC_TOPICS.PRICING:
      return HIREPOOL_PRICING_REDIRECT_RESPONSE;

    case HIREPOOL_PUBLIC_TOPICS.PRIVACY:
      return [
        `## HirePool Privacy Policy Summary (${HIREPOOL_PUBLIC_URLS.privacy})`,
        '- **Information Collected:** Personal details you provide (name, email, phone, resume, work history, skills, education, credentials, company details, AI interview video recordings, and assessment responses) plus automatic technical data (browser/device info, IP/location data, usage analytics, and cookies).',
        '- **How Data Is Used & Shared:** Used for job matching, evaluating AI interview responses, recruiter messaging, application notifications, service improvement, fraud prevention, and legal compliance. Shared with potential employers, authorized consultancies, service providers, or when required by law.',
        '- **Security & Retention:** Protected with encryption in transit and at rest, access controls, and regular security audits. Candidate profiles and application data are typically retained for **2 years** after last activity before anonymization or deletion.',
        '- **Your Rights & Age Policy:** You can request access, correction, deletion, restriction, portability, or withdraw consent. HirePool is not intended for individuals under 18.',
        '',
        `Read the full Privacy Policy (updated March 2026) at ${HIREPOOL_PUBLIC_URLS.privacy} or email ${HIREPOOL_PUBLIC_URLS.email}.`
      ].join('\n');

    case HIREPOOL_PUBLIC_TOPICS.TERMS:
      return [
        `## HirePool Terms of Service Summary (${HIREPOOL_PUBLIC_URLS.terms})`,
        '- **Platform & Accounts:** Covers use of HirePool across Candidate, Recruiter/Company, and Consultancy accounts. Users must provide accurate information and safeguard credentials, and must not scrape data, tamper with systems, spam, or act unlawfully.',
        '- **Content & Intellectual Property:** You keep ownership of submitted resumes and profiles while granting HirePool a license to store and display them to operate the service.',
        '- **AI Features:** AI-generated job recommendations and interview evaluations are advisory suggestions — human recruiters make final hiring decisions, and HirePool does not guarantee employment or hires.',
        '- **Subscriptions & Legal:** Paid plans renew automatically unless cancelled prior to the renewal date, and accounts can be deleted anytime via settings. Governed by the laws of **Singapore**, with disputes resolved through negotiation or binding arbitration in Singapore.',
        '',
        `Read the full Terms of Service (updated March 2026) at ${HIREPOOL_PUBLIC_URLS.terms} or contact ${HIREPOOL_PUBLIC_URLS.email}.`
      ].join('\n');

    case HIREPOOL_PUBLIC_TOPICS.FRESHERS:
      return 'Yes — **HirePool supports freshers and entry-level candidates**. Candidate profiles allow **0+ years of experience**, and HirePool job listings include an **entry** experience level alongside mid, senior, lead, and executive roles (depending on active employer openings).';

    case HIREPOOL_PUBLIC_TOPICS.WORK_MODES:
      return 'Yes — you can search active HirePool openings filtered by work mode (**remote**, **hybrid**, and **onsite**), employment type (**full-time**, **contract**, and **contract-to-hire**), skills, locations, experience level, and salary range.';

    case HIREPOOL_PUBLIC_TOPICS.EXPERIENCED:
      return 'Yes — **HirePool supports experienced professionals** across **mid**, **senior**, **lead**, and **executive** experience levels, in addition to entry-level roles. Once signed in, AI matching evaluates your experience, skills, and preferences against active openings.';

    case HIREPOOL_PUBLIC_TOPICS.MATCHING:
      return 'HirePool’s **AI job matching** evaluates your candidate profile — including skills, years of experience, location, education, and work preferences — against active job requirements to generate match scores once you are signed in with a completed profile.';

    case HIREPOOL_PUBLIC_TOPICS.MULTI_APPLY:
      return 'Yes — once signed in with your HirePool candidate profile, you can apply to **multiple different active jobs** without re-entering your profile details (duplicate applications to the same job are prevented).';

    case HIREPOOL_PUBLIC_TOPICS.PROFILE_COMPLETION:
      return [
        'You can complete your **HirePool** profile right after email verification during signup, or update it anytime from **My Profile** (or here in chat once signed in):',
        '- **Candidate profile:** Fill in your **Name**, **Phone**, **Location**, **Job Title**, **Years of Experience**, **Skills**, **Professional Summary**, **Education**, and **Work Experience** (you can also upload a PDF resume when signed in as a candidate).',
        '- **Company / Consultancy profile:** Add your organization name, industry, location, and contact details during onboarding or profile settings.'
      ].join('\n');

    case HIREPOOL_PUBLIC_TOPICS.PLATFORM:
      return `**HirePool** (${HIREPOOL_PUBLIC_URLS.home}) is an AI-powered talent acquisition platform connecting **Candidates**, **Companies / Employers**, and **Consultancies / Staffing Agencies** with smart job matching, AI video interviews, screening assessments, resume parsing, and real-time application tracking.`;

    default:
      return null;
  }
}
