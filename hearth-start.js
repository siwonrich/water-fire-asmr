try{
 const {createVolume}=await import('./hearth-volume.js');
 window.hearthVolume=createVolume(document.querySelector('#hearth'));
 document.querySelector('#hearth').style.touchAction='none';
 document.querySelector('#hint').textContent='옆의 장작을 끌어 넣으세요. 벽난로 속 장작을 잡고 위아래나 좌우로 끌면 회전합니다.';
}catch(error){
 console.warn('Using the canvas hearth renderer.',error);
 document.querySelector('#hint').textContent='이 기기에서는 2D로 표시됩니다. 옆의 참나무 장작을 끌어 넣으세요.';
}
const app=document.createElement('script');app.src='fire.js';document.body.append(app);
