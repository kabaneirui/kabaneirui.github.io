import {weatherKind,validateRealWeather} from '../../assets/farm/weather.js';
/** One fixed manor location, shared cache; no visitor IP geolocation or credentials. */
export function createWeatherProvider(env,{fetcher=fetch}={}){
  const configured=['MANOR_LATITUDE','MANOR_LONGITUDE','MANOR_LOCATION','MANOR_TIME_ZONE'].every(k=>typeof env[k]==='string'&&env[k].trim());
  let latest=null,nextAttempt=0,inflight=null;
  function settings(){if(!configured)return null;const latitude=Number(env.MANOR_LATITUDE),longitude=Number(env.MANOR_LONGITUDE);if(!Number.isFinite(latitude)||latitude< -90||latitude>90||!Number.isFinite(longitude)||longitude< -180||longitude>180)throw Error('坐标无效');new Intl.DateTimeFormat('zh-CN',{timeZone:env.MANOR_TIME_ZONE});return {latitude,longitude};}
  function peek(now){try{return latest?validateRealWeather(latest,now):null;}catch{return null;}}
  async function get(now){
    if(!configured)return {status:'unconfigured',current:null};
    if(inflight)await inflight;
    if(now<nextAttempt)return {status:peek(now)?'available':'unavailable',current:peek(now)};
    if(!inflight){nextAttempt=now+900000;inflight=(async()=>{
      try{const config=settings(),url=new URL('https://api.open-meteo.com/v1/forecast');for(const[k,v]of Object.entries({...config,current:'temperature_2m,weather_code,is_day',timezone:env.MANOR_TIME_ZONE,timeformat:'unixtime',forecast_days:1}))url.searchParams.set(k,String(v));
        const r=await fetcher(url.href,{signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error('天气服务暂不可用');const data=await r.json(),c=data.current;if(!c||![0,1].includes(c.is_day))throw Error('天气数据不完整');
        latest=validateRealWeather({source:'open-meteo',kind:weatherKind(c.weather_code),temperature:c.temperature_2m,night:c.is_day===0,location:env.MANOR_LOCATION,timeZone:env.MANOR_TIME_ZONE,observedAt:c.time*1000,fetchedAt:now},now);
      }catch{nextAttempt=now+300000;}
    })().finally(()=>{inflight=null;});}await inflight;const current=peek(now);return {status:current?'available':'unavailable',current};
  }
  return {get,peek};
}
