import { orderEmail } from '../../../packages/core/src/emailDesign.ts';
/** Static by design: no order details, personal data or untrusted URLs enter this email. */
export function orderUpdateEmail() {
  return orderEmail();
}
