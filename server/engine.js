export const TEAMS = [
 {code:'IND', name:'India', players:['R. Sharma','S. Gill','V. Kohli','S. Yadav','H. Pandya','R. Jadeja','A. Patel','K. Yadav','J. Bumrah','M. Siraj','A. Singh']},
 {code:'AUS', name:'Australia', players:['T. Head','M. Marsh','S. Smith','G. Maxwell','M. Stoinis','T. David','M. Wade','P. Cummins','M. Starc','A. Zampa','J. Hazlewood']}
];
export const bucketOf = n => n<=5?'0-5':n<=10?'6-10':'11+';
export const pointsFor = (pred, actual) => [10,3,0][Math.abs(['0-5','6-10','11+'].indexOf(pred)-['0-5','6-10','11+'].indexOf(actual))];
export const overs = n => Math.floor(n/6)+'.'+n%6;
export const rate = (runs, legal) => legal? +(runs*6/legal).toFixed(2):0;
export function newInnings(innings=1,target=null,previous=null){
 const team=TEAMS[(innings-1)%2];
 return {innings, fixture:Math.ceil(innings/2), batting:team.code, bowling:TEAMS[innings%2].code, runs:0,wickets:0,legalBalls:0,overRuns:0,overStarted:false,ended:false,target,previous,batters:team.players.map(name=>({name,runs:0,balls:0,fours:0,sixes:0,out:false})),bowlers:TEAMS[innings%2].players.slice(-5).map(name=>({name,legalBalls:0,runs:0,wickets:0})),striker:0,nonStriker:1,nextBatter:2, recent:[], overs:'0.0',runRate:0,result:null};
}
export function advance(state, random=Math.random){
 let s=structuredClone(state);
 if(s.ended) s=newInnings(s.innings+1,s.innings%2?s.runs+1:null,s.innings%2?{team:s.batting,runs:s.runs,wickets:s.wickets,overs:s.overs,batters:s.batters,bowlers:s.bowlers}:null);
 const inning=s.innings, over=Math.floor(s.legalBalls/6)+1, ball=s.legalBalls%6+1;
 const {extra,isLegal,isWicket,batRuns}=draw(random);
 const runs=batRuns+(extra?1:0), batter=s.batters[s.striker], bowler=s.bowlers[(over-1)%s.bowlers.length];
 s.runs+=runs; s.overRuns+=runs; s.overStarted=true; bowler.runs+=runs;
 if(isLegal){s.legalBalls++;batter.balls++;bowler.legalBalls++;}
 batter.runs+=batRuns; if(batRuns===4)batter.fours++; if(batRuns===6)batter.sixes++;
 if(isWicket){s.wickets++;batter.out=true;bowler.wickets++;if(s.nextBatter<11)s.striker=s.nextBatter++;}
 if(batRuns%2)[s.striker,s.nonStriker]=[s.nonStriker,s.striker];
 const complete=isLegal&&s.legalBalls%6===0;
 if(complete)[s.striker,s.nonStriker]=[s.nonStriker,s.striker];
 s.ended=s.wickets===10||s.legalBalls===120||(s.target!==null&&s.runs>=s.target);
 s.overs=overs(s.legalBalls); s.runRate=rate(s.runs,s.legalBalls);
 const label=extra==='wide'?'Wd':extra==='no-ball'?'Nb':isWicket?'W':String(runs);
 s.recent=[...s.recent,{label,over,ball}].slice(-12);
 let settled=null;
 if(complete||s.ended){settled={innings:inning,over,runs:s.overRuns};s.overRuns=0;s.overStarted=false;}
 if(s.ended&&s.target!==null) s.result=s.runs>=s.target?s.batting+' won by '+(10-s.wickets)+' wickets':s.runs===s.target-1?'Match tied':s.bowling+' won by '+(s.target-1-s.runs)+' runs';
 return {state:s,settled,delivery:{innings:inning,over,ball,runs,batRuns,extra,isLegal,isWicket,batter:batter.name,bowler:bowler.name,score:s}};
}
export function predictionWindow(s){
 if(s.ended)return {innings:s.innings+1,over:1};
 const over=Math.floor(s.legalBalls/6)+1;
 if(s.overStarted&&over===20)return s.innings%2?{innings:s.innings+1,over:1}: {innings:s.innings+1,over:1};
 return {innings:s.innings,over:over+(s.overStarted?1:0)};
}
export const ballEvent=b=>({...b,type:'ball'});

function draw(random){
 const roll=random(), extra=roll<.035?'wide':roll<.055?'no-ball':null, isLegal=!extra,isWicket=isLegal&&roll<.105;
 const batRuns=isWicket||extra?0:roll<.32?0:roll<.64?1:roll<.78?2:roll<.81?3:roll<.95?4:6;
 return {extra,isLegal,isWicket,batRuns};
}

// Independent, repeatable samples. Never advance the live simulator or its RNG.
export function forecast(s,seq){
 let seed=(seq^0x45d9f3b)>>>0;
 const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 function finish(runs,balls,wickets,target=Infinity){
  while(balls<120&&wickets<10&&runs<target){
   const d=draw(random);
   runs+=d.extra?1:d.batRuns;
   if(d.isLegal)balls++;
   if(d.isWicket)wickets++;
  }
  return runs;
 }
 const trials=1200;
 let ind=0,tie=0;
 for(let n=0;n<trials;n++){
  const first=s.target===null?finish(s.runs,s.legalBalls,s.wickets):s.target-1;
  const second=s.target===null?finish(0,0,0,first+1):finish(s.runs,s.legalBalls,s.wickets,s.target);
  if(first===second)tie++;else if(first>second)ind++;
 }
 return {ind,tie,aus:trials-tie-ind,trials};
}

export function stands(rows){
 let runs=0,balls=0,start=0,at=0;
 const falls=[];
 for(const d of rows){
  runs+=d.runs;
  if(d.isLegal)balls++;
  if(d.isWicket){
   falls.push({name:d.batter,score:runs,overs:overs(balls),stand:runs-start,balls:balls-at});
   start=runs;at=balls;
  }
 }
 return {runs:runs-start,balls:balls-at,falls};
}
