import { brandColors as c } from '@tailormade/core';
/** Status semantics remain distinct from brand colour and always accompany a text label. */
export function statusColors(value: string) {
 const v=value.toLowerCase().replaceAll('_',' ');
 if(/cancel|reject|fail|error|disput|issue/.test(v))return {background:'#FCE5EB',text:c.danger};
 if(/complet|delivered|inspection passed|approved|ready|selected/.test(v))return {background:c.mint,text:c.success};
 if(/dispatch|delivery|transit/.test(v))return {background:c.mint,text:c.success};
 if(/production|inspect|quality/.test(v))return {background:c.soft,text:c.accentPressed};
 if(/assign|quot|review|approval|payment|paid|pending/.test(v))return {background:c.peach,text:c.warning};
 return {background:c.soft,text:c.muted};
}
