import {mountSiteNavigation,mountGamePicker} from './site-navigation.js?noticeboard-v1';
import {showLobby} from '/assets/arcade/games.js';
// Wait for existing deferred modules to mount before moving their original live nodes.
function boot(){const navigation=mountSiteNavigation(document.getElementById('site-sections'),{leaveGame:()=>showLobby(false)});if(navigation)mountGamePicker(document.getElementById('site-game-picker'));}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
