/** Validate external weather at the boundary; never pass provider JSON into a save. */
export function weatherKind(code){if(!Number.isInteger(code)||code<0||code>99)throw Error('天气代码无效');if(code===0)return 'sunny';if([1,2,3,45,48].includes(code))return 'cloudy';if([71,73,75,77,85,86].includes(code))return 'snow';if([51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(code))return 'rain';throw Error('未支持的天气代码');}
export function validateRealWeather(raw,now){
  if(!raw||raw.source!=='open-meteo'||!Number.isFinite(raw.temperature)||raw.temperature< -100||raw.temperature>70||!['sunny','cloudy','rain','snow'].includes(raw.kind)||typeof raw.night!=='boolean'||!Number.isSafeInteger(raw.observedAt)||!Number.isSafeInteger(raw.fetchedAt)||raw.observedAt>now+300000||raw.observedAt<now-7200000||raw.fetchedAt>now+300000||raw.fetchedAt<now-7200000||typeof raw.location!=='string'||!raw.location.trim()||raw.location.length>40)throw Error('真实天气信息无效或已过期');
  try{new Intl.DateTimeFormat('zh-CN',{timeZone:raw.timeZone}).format(now);}catch{throw Error('庄园时区无效');}
  return {source:'open-meteo',kind:raw.kind,temperature:raw.temperature,night:raw.night,location:raw.location,timeZone:raw.timeZone,observedAt:raw.observedAt,fetchedAt:raw.fetchedAt,stale:now-raw.fetchedAt>1800000};
}
