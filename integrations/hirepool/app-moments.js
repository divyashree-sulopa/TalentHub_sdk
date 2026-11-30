/**
 * In-app bot: "helpful moments" — a short, useful prompt chosen from the user's own
 * HirePool data, shown instead of a plain timed popup.
 *
 * Step 1 moments:
 * - company: no jobs posted yet; applications waiting for review
 * - candidate: profile under 70% complete; complete-enough profile but no applications
 * - agency: empty bench
 *
 * Pure function: nothing is guessed. If the data needed for a moment could not be
 * read, that moment is simply not offered.
 */

const CANDIDATE_LOW_PROFILE_PERCENT = 70;

function count(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** Total items in a HirePool list response ({ items, total } or a plain array), or null. */
function listTotal(data) {
  if (Array.isArray(data)) return data.length;
  if (data && typeof data === 'object') {
    const total = count(data.total);
    if (total !== null) return total;
    if (Array.isArray(data.items)) return data.items.length;
  }
  return null;
}

/**
 * @param {'candidate'|'client'|'consultancy'} role
 * @param {{ profile?: object|null, stats?: object|null, applications?: object|array|null, missing?: string[] }} data
 * @returns {{ id: string, text: string, action: { label: string, prompt?: string, kind?: 'prompt'|'profile-form'|'upload' } } | null}
 */
export function buildAppMoment(role, { profile = null, stats = null, applications = null, missing = [] } = {}) {
  if (role === 'client') {
    if (!stats || typeof stats !== 'object') return null;
    const totalJobs = count(stats.total_jobs);
    if (totalJobs === 0) {
      return {
        id: 'client_no_jobs',
        text: "Ready to post your first job? Paste the job details, or upload a job description and I'll fill them in for you.",
        action: { label: 'Post a job', kind: 'prompt', prompt: 'Post a job' }
      };
    }
    const waiting = count(stats.pending_review);
    if (waiting > 0) {
      return {
        id: 'client_applications_waiting',
        text: `**${waiting} application${waiting === 1 ? ' is' : 's are'} waiting for your review.** Want a quick look at them?`,
        action: { label: 'Review applications', kind: 'prompt', prompt: 'Review applications' }
      };
    }
    return null;
  }

  if (role === 'consultancy') {
    const bench = count(stats?.total_candidates) ?? listTotal(stats?.candidates);
    if (bench === 0) {
      return {
        id: 'agency_empty_bench',
        text: "Your bench is empty. Add candidates fast: upload several resumes at once and I'll create their profiles.",
        action: { label: 'Upload resumes', kind: 'upload' }
      };
    }
    return null;
  }

  if (role === 'candidate') {
    if (!profile) return null;
    const completion = Number.isFinite(profile.profile_completion_percentage)
      ? Math.round(profile.profile_completion_percentage)
      : null;
    if (completion !== null && completion < CANDIDATE_LOW_PROFILE_PERCENT) {
      const list = (Array.isArray(missing) ? missing : []).slice(0, 3).join(', ');
      return {
        id: 'candidate_profile_low',
        text: `A complete profile gets you better job matches. Yours is **${completion}%** complete${list ? `; still missing: ${list}` : ''}.`,
        action: { label: 'Complete now', kind: 'profile-form' }
      };
    }
    if (listTotal(applications) === 0) {
      return {
        id: 'candidate_no_applications',
        text: "You haven't applied to any jobs yet. Want to see the openings that match your profile?",
        action: { label: 'Show matching jobs', kind: 'prompt', prompt: 'Find matching jobs' }
      };
    }
    return null;
  }

  return null;
}
