import { brandColors } from './designSystem.ts';
import { authEmailCopy, type AuthEmailKind } from './emailDesign.ts';
/** Validate delivered MIME HTML, not configuration acknowledgement. Never consumes a link/token. */
export function inspectAuthEmailReceipt(
  receipt: { subject: string; html: string; project_ref: string },
  kind: AuthEmailKind,
) {
  const html = receipt.html.toLowerCase();
  const checks = {
    correct_project: receipt.project_ref === 'rlrwcwrkwtwlunpxlzuw',
    correct_subject: receipt.subject === authEmailCopy[kind].subject,
    shared_brand_colors: [
      brandColors.bg,
      brandColors.ink,
      brandColors.accent,
      brandColors.soft,
    ].every((color) => html.includes(color.toLowerCase())),
    current_wordmark: html.includes('tailormade') && html.includes('made for you.'),
    old_design_absent: !/#a64d32|#f6f4ee|#292d28/i.test(html),
    no_unexpanded_tokens: !html.includes('{{'),
    accessible_action:
      kind === 'reauthentication'
        ? html.includes('font-family:monospace')
        : html.includes('min-height:48px') && html.includes('<a '),
  };
  return { passed: Object.values(checks).every(Boolean), checks };
}
