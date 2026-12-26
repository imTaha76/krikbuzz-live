/* Conditional word trigram model. Each outcome has its own training distribution.
   Names and quantities are bound after decoding, never predicted. */
const corpus={
 run:[
  'Bowler to Batter, who picks up Runs from this delivery.',
  'Bowler to Batter, who adds Runs to the total.',
  'Batter picks up Runs to keep the scoreboard moving.',
  'Batter adds Runs from this delivery by Bowler.',
  'Batter takes Runs from the bowling of Bowler.',
  'Against Bowler, Batter picks up Runs from the delivery.',
  'Against Bowler, Batter takes Runs to keep the scoreboard moving.'
 ],
 dot:[
  'Bowler to Batter, no run on this delivery.',
  'Bowler to Batter, no change to the total.',
  'A dot ball from Bowler keeps Batter quiet.',
  'A dot ball from Bowler leaves the score unchanged.',
  'No run on this delivery from Bowler to Batter.',
  'No change to the total after a dot ball from Bowler.'
 ],
 wicket:[
  'Wicket! Bowler dismisses Batter on this delivery.',
  'Wicket! Bowler gets the better of Batter.',
  'A breakthrough for Bowler as Batter departs.',
  'A wicket for Bowler as Batter heads back.',
  'A breakthrough for Bowler with the dismissal of Batter.',
  'Wicket! Batter is out to Bowler.'
 ],
 extra:[
  'Extra from Bowler, one run added to the total.',
  'Extra from Bowler, one run to the batting side.',
  'Extra from Bowler adds one run to the total.',
  'Extra from Bowler adds one run to the batting side.',
  'Extra from Bowler means one run added to the score.'
 ]
};
const models=new Map();
for(const [type,examples] of Object.entries(corpus)){
 const counts=new Map();
 for(const line of examples){
  const words=['^','^',...line.split(' '),'$'];
  for(let i=2;i<words.length;i++){
   const context=words.slice(i-2,i).join(' ');
   if(!counts.has(context))counts.set(context,[]);
   counts.get(context).push(words[i]);
  }
 }
 models.set(type,counts);
}
export function generateLine(b,random=Math.random){
 const type=b.extra?'extra':b.isWicket?'wicket':b.runs?'run':'dot';
 const model=models.get(type);
 const slots={Batter:b.batter,Bowler:b.bowler,Extra:b.extra==='wide'?'Wide':'No-ball',Runs:b.runs===1?'one run':b.runs+' runs'};
 for(let attempt=0;attempt<100;attempt++){
  const words=['^','^'];
  for(let i=0;i<22;i++){
   const choices=model.get(words.slice(-2).join(' '));
   const next=choices[Math.floor(random()*choices.length)];
   if(next==='$')break;
   words.push(next);
  }
  const phrase=words.slice(2).join(' ');
  const required=type==='extra'?['Extra','Bowler']:type==='run'?['Batter','Runs']:type==='wicket'?['Bowler','Batter']:['Bowler'];
  if(type==='dot'&&(!/dot ball|no run|no change/i.test(phrase)||phrase.length>65||/^No .*Bowler (keeps|leaves)/.test(phrase)))continue;
  if(/adds one run added|(?:takes|picks up) Runs to the total/.test(phrase)||!phrase.endsWith('.')||required.some(k=>!phrase.includes(k))||Object.keys(slots).some(k=>phrase.split(k).length>2))continue;
  return phrase.replace(/Batter|Bowler|Extra|Runs/g,k=>slots[k]);
 }
 return null;
}

// Bernoulli-style word features for a small local moderation classifier.
const classes=[
 ['great shot','brilliant play','love this match','well played','come on india','great bowling','bad shot','a poor over','terrible batting','excellent batting','who will win','you are right','nice one','what a game','good catch','what a wicket','enjoying this match','great team','that was terrible','good work'],
 ['you are pathetic','you are worthless','shut up clown','worthless trash','you are garbage','get lost fool','you are a disgrace','nobody wants you here','you are a clown','you are pathetic trash','you are brainless','you are a useless fool','get lost scum','shut your mouth','i will hurt you','you are trash','you are a joke','drop dead','go away freak','you are disgusting']
];
const tokens=t=>[...new Set(t.toLowerCase().normalize('NFKC').match(/[a-z]+/g)||[])];
const freq=classes.map(rows=>{const counts=new Map();for(const row of rows)for(const token of tokens(row))counts.set(token,(counts.get(token)||0)+1);return counts});
export function toxic(text){
 let odds=0;
 for(const t of tokens(text))odds+=Math.log(((freq[1].get(t)||0)+1)/((freq[0].get(t)||0)+1));
 return odds>2.6 && /\b(pathetic|worthless|clown|trash|garbage|fool|disgrace|brainless|useless|scum|hurt|dead|freak|disgusting|shut)\b/i.test(text);
}

