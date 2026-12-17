import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { TIFFLoader } from 'three/addons/loaders/TIFFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { UltraHDRLoader } from 'three/addons/loaders/UltraHDRLoader.js';
//import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';

// WebGPU 影子工具
import { vec3, uniform, texture, depth, float } from 'three/tsl';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';

//轉USDZ&GLB檔案格式工具
import { USDZExporter } from 'three/addons/exporters/USDZExporter.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

//Outline工具
import { pass, time, oscSine, vec4 } from 'three/tsl';
import { outline } from 'three/addons/tsl/display/OutlineNode.js';

//Bloom工具
import { bloom } from 'three/addons/tsl/display/BloomNode.js';

//提供UI元件應用
import * as FXUI from 'https://cdn.jsdelivr.net/gh/Fimawork/threejs_tools@2.43/fx_hud.js';

// Transition tools
import { transition } from 'three/addons/tsl/display/TransitionNode.js';
import gsap from 'https://cdn.jsdelivr.net/npm/gsap@3.13.0/index.js';

// dof tools
import { mix, renderOutput, smoothstep } from 'three/tsl';
import { boxBlur } from 'three/addons/tsl/display/boxBlur.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';

//CSS2DRenderer工具
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

import Stats from 'three/addons/libs/stats.module.js';

export let targetPosition=null;

export let CameraDefaultPos, ControlsTargetDefaultPos;

export let renderPipeline, outlinePass;
export let selectedObjects = [];

// raycaster tools
export const pointer = new THREE.Vector2();
export const raycaster = new THREE.Raycaster();

///建議設置默認位置 posData[0]={ camera_pos:CameraDefaultPos, controlsTarget_pos:ControlsTargetDefaultPos};
///可自行擴充點位，EX:posData[1]={ camera_pos:new THREE.Vector3(267.359,339.340,302.847), controlsTarget_pos:new THREE.Vector3(-22.364,-14.285,25.345)};
export let posData=[]=[{ camera_pos:new THREE.Vector3(0, 5, 5), controlsTarget_pos:new THREE.Vector3(0, 0, 0)}];

export const dracoLoader = new DRACOLoader();

//須放置在init()內
export function SetupEnvironment(setting)
{
    if(setting==="onPrem")
    {
        //draco模組
        dracoLoader.setDecoderPath( './jsm/libs/draco/' );
        dracoLoader.preload();
    }

    if(setting==="cloud")
    {
        //draco模組
        dracoLoader.setDecoderPath( 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/libs/draco/' );
        dracoLoader.preload();
    }
}

//let camera_position=[{ camera_pos: new THREE.Vector3(0, 0, 0), controlsTarget_pos: new THREE.Vector3(0, 0, 0) }];
const camera_controls_params = {
	camera_x:0,
	camera_y:0,
	camera_z:0,
	controlsTarget_x:0,
	controlsTarget_y:0,
	controlsTarget_z:0
};

const stats = new Stats();

///main.js
//import {CameraDefaultPos,ControlsTargetDefaultPos} from "/main.js";

export function CameraManager(i)
{
    targetPosition=posData[i];
}

//可動態調整轉場時間
export function CameraManager_Type_B(i,thisCamera,thisControls,targetElement,duration)
{
	if (!posData || !posData[i]) {
        console.error(`CameraManager_Type_B: posData[${i}] 不存在`);
        return;
    }

    // 啟動相機位置與 target 的動畫
    LerpVector3(thisCamera.position, posData[i].camera_pos, duration);
    LerpVector3(thisControls.target, posData[i].controlsTarget_pos, duration);

    // 定義統一的中斷相機動畫函式
    const stopCameraAnimation = () => {
        stopLerpVector3(thisCamera.position);
        stopLerpVector3(thisControls.target);
    };

    let isMouseLeftPressed = false;
    let currentPointerXValue = 0;
    let currentPointerYValue = 0;

    const onPointerDown = (event) => {
        isMouseLeftPressed = true;
        currentPointerXValue = event.clientX;
        currentPointerYValue = event.clientY;
    };

    const onPointerMove = (event) => {
        if (!isMouseLeftPressed) return;

        const deltaX = Math.abs(event.clientX - currentPointerXValue);
        const deltaY = Math.abs(event.clientY - currentPointerYValue);

        // 使用者拖拽超過 10px，中斷動畫
        if (deltaX > 10 || deltaY > 10) {
            stopCameraAnimation();
        }
    };

    const onPointerUp = () => {
        isMouseLeftPressed = false;
    };

    const onWheel = () => {
        stopCameraAnimation();
    };

    // 綁定事件（若此函式會重複呼叫，建議在外部處理監聽器，或在觸發前先 removeEventListener）
    targetElement.addEventListener('pointerdown', onPointerDown);
    targetElement.addEventListener('pointermove', onPointerMove);
    targetElement.addEventListener('pointerup', onPointerUp);
    targetElement.addEventListener('wheel', onWheel, { passive: true });
}

export function SetDefaultCameraStatus(thisCameraDefaultPos,thisControlsTargetPos)
{
	CameraDefaultPos=thisCameraDefaultPos;
	ControlsTargetDefaultPos=thisControlsTargetPos;
}

export function UpdateCameraPosition(thisCamera,thisControls)//修正命名，原為UpdateCamerRotation
{
	const interpolation = 0.1; //鏡頭飛行時，平移的速度
    const threahold=0.01;//飛行至目標座標時，相機模組的中心與目標座標的停止距離

	if(targetPosition!=null)
	{
		if(thisCamera.position.distanceTo(targetPosition.camera_pos)>threahold||thisControls.target.distanceTo(targetPosition.controlsTarget_pos)>threahold)
    	{
			thisCamera.position.lerpVectors(thisCamera.position,targetPosition.camera_pos,interpolation);
			thisControls.target.lerpVectors(thisControls.target,targetPosition.controlsTarget_pos,interpolation);
    	}

		else
		{
			targetPosition=null;
		}
	}

    thisControls.update();
}

export function RealtimeCameraTarget(target,thisCamera,distanceLerp,relativeHeight,zoom_threahold)
{
    let newCameraPos=new THREE.Vector3(LerpFloat(thisCamera.position.x,target.position.x,distanceLerp), target.position.y+relativeHeight,LerpFloat(thisCamera.position.z,target.position.z,distanceLerp));

    let newControlsTargetPos=target.position;

    if(thisCamera.position.distanceTo(target.position)>zoom_threahold)
    {
        targetPosition={ camera_pos:newCameraPos, controlsTarget_pos:newControlsTargetPos};
    }
}

export function SceneTag(target,lable,offset,targetCam)  
{
	try 
	{
		var width = window.innerWidth, height = window.innerHeight;
	    var widthHalf = width / 2, heightHalf = height / 2;
		const worldPosition = new THREE.Vector3();
		target.getWorldPosition(worldPosition);
		var pos_3D = worldPosition.clone()
	    //var pos_3D = _target.position.clone();///object.position 取得的是相對座標（即該物體相對於其父物體的座標），而不是世界座標。

	    pos_3D.project(targetCam);
	    pos_3D.x = ( pos_3D.x * widthHalf ) + widthHalf;
	    pos_3D.y = - ( pos_3D.y * heightHalf ) + heightHalf;

		lable.style.cssText = `position:absolute;top:${pos_3D.y/height*100+offset.y}%;left:${pos_3D.x/width*100+offset.x}%;`;
	}

	catch (error) 
	{
		console.log(`Error Setting Camera Default Property.${error}`);
	}
}

export function InstFBXLoader(filePath,thisPos,thisRot,thisScale,thisName,thisParent,thisScene)
{
    let thisObject =new THREE.Object3D();

    const loader = new FBXLoader();
    loader.load( filePath, function ( object ) {
        
        for(let i=0;i<object.children.length;i++)
        {
            thisObject.add(object);
        }

        thisObject.position.copy(thisPos);
        thisObject.rotation.set(thisRot.x, thisRot.y, thisRot.z);
        thisObject.scale.set(thisScale,thisScale,thisScale);
        
        if(thisParent!=null)
        {
            thisParent.add(thisObject)
        }

        else
        {
            thisScene.add( thisObject );
        }
        
        thisObject.name=thisName;
    } );
}


export function InstGLTFLoader(filePath,thisPos,thisRot,thisScale,thisName,thisParent,thisScene)
{
	const loader = new GLTFLoader();
	loader.load( filePath, function ( gltf ) {

		const model = gltf.scene;
		model.position.copy(thisPos);
		model.rotation.set(thisRot.x, thisRot.y, thisRot.z);
		model.scale.set(thisScale,thisScale,thisScale);
		model.name=thisName;

		if(thisParent!=null)
		{
			thisParent.add(model)
		}

		else
		{
			thisScene.add( model );
		}

	});
}

export function InstGLTFDracoLoader(filePath,thisPos,thisRot,thisScale,thisName,thisParent,thisScene)
{
    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);
    loader.load( filePath, function ( gltf ) {

        const model = gltf.scene;
        model.position.copy(thisPos);
        model.rotation.set(thisRot.x, thisRot.y, thisRot.z);
        model.scale.set(thisScale,thisScale,thisScale);
        model.name=thisName;

        if(thisParent!=null)
        {
            thisParent.add(model)
        }

        else
        {
            thisScene.add( model );
        }

    });
}

//加密模組
export function Base64ToArrayBuffer(base64) 
{
	// 去除所有非 base64 字元
	base64 = base64.replace(/[^A-Za-z0-9+/=]/g, "");

	const binary = atob(base64);
	const len = binary.length;
	const bytes = new Uint8Array(len);

	for (let i = 0; i < len; i++) 
	{
	    bytes[i] = binary.charCodeAt(i);
	}

	return bytes.buffer;
}


export function InstGLTFDracoBase64Loader(base64String,thisPos,thisRot,thisScale,thisName,thisParent,thisScene)
{

	const arrayBuffer = Base64ToArrayBuffer(base64String);

    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);
    
    loader.parse(
        arrayBuffer,
        '',
        (gltf) => {
            
            const model = gltf.scene;
            model.position.copy(thisPos);
            model.rotation.set(thisRot.x, thisRot.y, thisRot.z);
            model.scale.set(thisScale,thisScale,thisScale);
            model.name=thisName;

            if(thisParent!=null)
            {
                thisParent.add(model)
            }

            else
            {
                thisScene.add( model );
            }

        },
        (error) => {
            console.error('Failed to load model:', error);
        }
    );
}

//搭配其他GLTF Loader使用，用來降低Drawcall，提高效能。
export function ReturnBufferGeometry(target,thisMaterial,thisParent,thisScene)
{
    const geometries = [];
    const defaultMaterial= new THREE.MeshStandardMaterial();

    target.traverse( function ( object ) {	

        if ( object.isMesh && object.geometry)
        {
            if(thisMaterial==null)
            {
                defaultMaterial.color.set(object.material.color);
                defaultMaterial.roughness=object.material.roughness;
                defaultMaterial.metalness=object.material.metalness;
                defaultMaterial.transparent= object.material.transparent;
                defaultMaterial.opacity = object.material.opacity;
                defaultMaterial.needsUpdate = true;
            }

            object.updateWorldMatrix(true, false);
            const clonedGeo = object.geometry.clone();
            clonedGeo.applyMatrix4(object.matrixWorld);
            geometries.push(clonedGeo);  
        }
    })

    target.visible=false;
    
    const mergedGeo = mergeGeometries( geometries, true);	
    let mergedMesh;

    if(thisMaterial==null)
    {
        mergedMesh = new THREE.Mesh(mergedGeo, defaultMaterial);
    }

    else
    {
        mergedMesh = new THREE.Mesh(mergedGeo, thisMaterial);
    }
    
    mergedMesh.name="BufferGeometry_"+target.name;

    if(thisParent!=null)
    {
        thisParent.attach(mergedMesh)
    }

    else
    {
        thisScene.add( mergedMesh );
    }

    //呼叫的地方可拿到合併後的 Mesh。沒有用變數接住時，回傳值就直接被丟掉，函式其他的動作照常執行。
	return mergedMesh;
}

export function InstTiffLoader(thisObject,filePath,thisPos,thisRot,thisScale,tintColor, opacity, thisParent, thisScene)
{
    const loader = new TIFFLoader();
    const geometry = new THREE.PlaneGeometry();
    loader.load( filePath, function ( texture ) 
    {
        texture.colorSpace = THREE.SRGBColorSpace;
    
        const material = new THREE.MeshBasicMaterial( { color: tintColor,map: texture, transparent: true, blending: THREE.AdditiveBlending,side: THREE.DoubleSide,opacity:opacity,depthWrite: false } );
        const mesh = new THREE.Mesh( geometry, material );
        const imageWidth = texture.image.width*0.01;
        const imageHeight = texture.image.height*0.01;
        
        mesh.position.copy(thisPos);
        mesh.scale.set(thisScale.x*imageWidth,thisScale.y*imageHeight,1);
        mesh.rotation.set(thisRot.x, thisRot.y, thisRot.z);
        thisObject.add(mesh);	
        
        if(thisParent!=null)
        {
            thisParent.add(thisObject)
        }
    
        else
        {
            thisScene.add( thisObject );
        }
        
    });
}

export function InstLineMesh(target_A,target_B,thisMaterial,thisScale,thisName,thisParent,thisScene) 
{
    const thisLineMesh =new THREE.Object3D();
    
    const pos_A = new THREE.Vector3();
    target_A.getWorldPosition(pos_A);

    const pos_B = new THREE.Vector3();
    target_B.getWorldPosition(pos_B);

    const destinations = new THREE.CatmullRomCurve3([pos_A, pos_B]);
    const extrusionSegments=100;
    const radiusSegments=30;
    const closed=false;
    const tubeGeometry = new THREE.TubeGeometry( destinations, extrusionSegments, thisScale, radiusSegments, closed );
    const mesh = new THREE.Mesh( tubeGeometry, thisMaterial );
    
    thisLineMesh.add( mesh );
    thisLineMesh.name=thisName;

    //thisScene.add(thisLineMesh);

    if(thisParent!=null)
    {
        thisParent.add(thisLineMesh)
    }
    
    else
    {
        thisScene.add( thisLineMesh );
    }
}

export function InstCurveLineMesh(target_A,target_B,thisMaterial,thisScale,thisHeight,thisName,thisParent,thisScene,thisLightBallColor) 
{
    const thisLineMesh =new THREE.Object3D();

    const pos_A = new THREE.Vector3();
    target_A.getWorldPosition(pos_A);

    const pos_B = new THREE.Vector3();
    target_B.getWorldPosition(pos_B);

    const pos_Middle = new THREE.Vector3((pos_A.x+pos_B.x)/2,thisHeight,(pos_A.z+pos_B.z)/2);

    const pos_Middle_A = new THREE.Vector3((pos_A.x+pos_Middle.x)/2,0.8*thisHeight,(pos_A.z+pos_Middle.z)/2);

    const pos_Middle_B = new THREE.Vector3((pos_Middle.x+pos_B.x)/2,0.8*thisHeight,(pos_Middle.z+pos_B.z)/2);

    const destinations = new THREE.CatmullRomCurve3([pos_A,pos_Middle_A, pos_Middle,pos_Middle_B,pos_B]);
    destinations.curveType = 'centripetal';
    const extrusionSegments=100;
    const radiusSegments=30;
    const closed=false;
    const tubeGeometry = new THREE.TubeGeometry( destinations, extrusionSegments, thisScale, radiusSegments, closed );
    const mesh = new THREE.Mesh( tubeGeometry, thisMaterial );
    
    thisLineMesh.add( mesh );
    thisLineMesh.name=thisName;

    const geometry = new THREE.SphereGeometry( 1.5, 32, 16 ); 
    const material = new THREE.MeshBasicMaterial({color: thisLightBallColor});
    const ball = new THREE.Mesh( geometry, material );
    const clock = new THREE.Clock();
    let step=0;

    if(thisLightBallColor!=null)
    { 
        thisScene.add( ball );
        TrafficAnim();
    }
    
    if(thisParent!=null)
    {
        thisParent.add(thisLineMesh)
    }
    
    if(thisParent===null)
    {
        thisScene.add( thisLineMesh );
    }

    function TrafficAnim()
    {
        requestAnimationFrame(TrafficAnim);
        step=THREE.MathUtils.pingpong (clock.elapsedTime-clock.getDelta(), 1);
        ball.position.copy(destinations.getPoint(step));
    }
}

export function SetupDafaultMaterial(filePath , defultMaterial)
{
	let i=0;

	const loader = new FBXLoader();
	loader.load( filePath, function ( object ) {

		object.traverse( function ( object ) {

			if ( object.isMesh )
			{
				defultMaterial[i]=object.material;
				i++;
			}
		})
	});

}
	

export function SwitchMaterial(thisObject , defultMaterial, newMaterial)
{	
	if(newMaterial!=null)
	{
		let i=0;

		thisObject.traverse( function ( object ) {

			if ( object.isMesh )
			{
				object.material=newMaterial;
			}

		});
	}

	else
	{		
		let j=0;

		thisObject.traverse( function ( object ) {

			if ( object.isMesh )
			{
				object.material=defultMaterial[j];
				j++;
			}

		});	
	}
}

export function Camera_Inspector(targetCamera,thisControls)
{
    const params = 
    {
        copyCameraPositionData: function() 
        {
            const camera_position = `${camera_controls_params.camera_x},${camera_controls_params.camera_y},${camera_controls_params.camera_z}`;

            // 調用剪貼簿 API
            navigator.clipboard.writeText(camera_position).then(() => {
                console.log('座標已複製到剪貼簿:', camera_position);

                // 選做：給使用者一點視覺回饋
                alert('座標已複製！\n' + camera_position);
            }).catch(err => {
                console.error('複製失敗', err);
            });
        },

        copyControlsTargetData: function() 
        {
            const controls_target = `${camera_controls_params.controlsTarget_x},${camera_controls_params.controlsTarget_y},${camera_controls_params.controlsTarget_z}`;

            // 調用剪貼簿 API
            navigator.clipboard.writeText(controls_target).then(() => {
                console.log('座標已複製到剪貼簿:', controls_target);

                // 選做：給使用者一點視覺回饋
                alert('座標已複製！\n' + controls_target);
            }).catch(err => {
                console.error('複製失敗', err);
            });
        }
    };

    const gui = new GUI();
    const CameraTransform = gui.addFolder( 'Camera Position' );

    CameraTransform.add( camera_controls_params, 'camera_x').listen();

    CameraTransform.add( camera_controls_params, 'camera_y').listen();

    CameraTransform.add( camera_controls_params, 'camera_z').listen();

    CameraTransform.add( params, 'copyCameraPositionData' ).name('Copy Camera Position');

    const ControlsTransform = gui.addFolder( 'ControlsTarget Position' );

    ControlsTransform.add( camera_controls_params, 'controlsTarget_x').listen();

    ControlsTransform.add( camera_controls_params, 'controlsTarget_y').listen();

    ControlsTransform.add(camera_controls_params, 'controlsTarget_z').listen();

    ControlsTransform.add( params, 'copyControlsTargetData' ).name('Copy Controls Target');

    FetchCameraPivotPosition();

    function FetchCameraPivotPosition()
    {
        requestAnimationFrame(FetchCameraPivotPosition);

        camera_controls_params.camera_x=targetCamera.position.x.toFixed(3);
        camera_controls_params.camera_y=targetCamera.position.y.toFixed(3);
        camera_controls_params.camera_z=targetCamera.position.z.toFixed(3);

        camera_controls_params.controlsTarget_x=thisControls.target.x.toFixed(3);
        camera_controls_params.controlsTarget_y=thisControls.target.y.toFixed(3);
        camera_controls_params.controlsTarget_z=thisControls.target.z.toFixed(3);
    }
}


export async function SetSVGFillColor(thisSVGObject,thisFillColor)
{
    try {
         
        const obj = document.getElementById(thisSVGObject);
        const svgDoc = obj.contentDocument;

        svgDoc.querySelectorAll('path').forEach((path) => {
            path.setAttribute('fill', thisFillColor);
        });
          
        svgDoc.querySelectorAll('polygon').forEach((polygon) => {
            polygon.setAttribute('fill', thisFillColor);
        });

        svgDoc.querySelectorAll('rect').forEach((rect) => {
            rect.setAttribute('fill', thisFillColor);
        });
 
    }

    catch (error) {
        console.error('Error checking SVG tags:', error);
    }
}

export function ImageBlinkingEffect(thisImage,cssEffect)
{
    const target = document.getElementById(thisImage);
    target.classList.add(cssEffect);
}

export function InputEvent()
{
    if(targetPosition!=null)
    {
        targetPosition=null
    }
}

export function InputEventListener(targetElement)
{
    let isMouseLeftPressed=false;
    var newPointerXValue=0;
    var newPointerYValue=0;
    var currentPointerXValue=0;
    var currentPointerYValue=0;

    targetElement.addEventListener( 'pointermove', (event)=>{

        newPointerXValue=event.clientX;
        newPointerYValue=event.clientY;

        if(isMouseLeftPressed)
        {
            if(Math.abs(newPointerXValue-currentPointerXValue)>10||Math.abs(newPointerYValue-currentPointerYValue)>10)
            {
                if(targetPosition!=null)
                {
                    targetPosition=null;
                }
            }
        }
    });

    targetElement.addEventListener("pointerdown", (event) => {
        
        isMouseLeftPressed=true;
        currentPointerXValue=newPointerXValue;
        currentPointerYValue=newPointerYValue;

    });

    targetElement.addEventListener("pointerup", (event) => {

        isMouseLeftPressed=false;

    });

    targetElement.addEventListener("wheel", (event) => {

        if(targetPosition!=null)
        {
            targetPosition=null;
        }
        
  });
}

export function FindMataterialByName(thisName,thisMaterial,thisScene)
{
    thisScene.traverse(function (child){

      if (child.isMesh && child.material) {
        const material = child.material;

        // 單一材質情況
        if (material.name === thisName) {
          console.log("找到了！", material);
          console.log("找到了！", material.type);
          thisMaterial=material;
        }

        // 如果是多重材質（Array）
        if (Array.isArray(material)) {
          material.forEach(mat => {
            if (mat.name === thisName) {
              console.log("找到了一個在陣列中的材質：", mat);
              console.log("找到了一個在陣列中的材質：", mat.type);
              thisMaterial=mat;
            }
          });
        }
      }

    });
}

export function Material_Editor(target,param)
{
    const targetMaterial= new THREE.MeshStandardMaterial();
    
    targetMaterial.color.set(param.color);
    targetMaterial.roughness=param.roughness;
    targetMaterial.metalness=param.metalness;
    
    if(param.texture_img!=null)
    {
        const loader = new THREE.TextureLoader();
        targetMaterial.map = loader.load(param.texture_img);
        targetMaterial.map.wrapS = THREE.RepeatWrapping;
        targetMaterial.map.wrapT = THREE.RepeatWrapping;
        targetMaterial.map.repeat.set(param.texture_repeat_x, param.texture_repeat_y);
        targetMaterial.map.offset.set(param.texture_offset_x, param.texture_offset_y);
    }

    if(param.normalMap_img!=null)
    {
        const loader_normal = new THREE.TextureLoader();
        targetMaterial.normalMap = loader_normal.load(param.normalMap_img);
        targetMaterial.normalScale.set(param.normal_scale, param.normal_scale);  
    }
    
    targetMaterial.transparent= param.transparent;
    targetMaterial.alphaHash= param.alphahash;
    targetMaterial.opacity = param.opacity;
    targetMaterial.needsUpdate = true;

    target.traverse( function ( object ) {
        if ( object.isMesh )
        {	
            object.material=targetMaterial;
        }
    });
}

//搭配Material_Editor使用
const param_ = {
	color:0xff9900,
    roughness:0.1,
    metalness:0.9,
    texture_img:'./textures/Patina copper_200_DB.jpg',
    texture_repeat_x:5,
    texture_repeat_y:5,
    texture_offset_x:0,
    texture_offset_y:0,
    normalMap_img:'./textures/Patina copper_200_DB.jpg',
    normal_scale:2,
    transparent:false,
    alphahash:false,
    opacity:1
};

//以Mesh名稱搜尋材質球
export function Material_Inspector(thisScene) 
{
    const gui = new GUI();
    gui.title('材質檢查器A');

    let material= new THREE.MeshPhysicalMaterial( {
		color: 0xffffff, metalness: 0.25, roughness: 0, transmission: 1.0
    } );

    let entity_list=[];

    thisScene.traverse((child) => {
        if (child.name !="") 
        {
            entity_list.push(child.name);   
        }
    });

    let item ={name: entity_list[0],};

    
    function UpdateItem()
    {
        thisScene.getObjectByName(item.name).traverse( function ( object ) {
            if ( object.isMesh )
            {	
                material=object.material;
            }
        });

        UpdateContent();
    }

    ///設定初始化時的材質球
    thisScene.getObjectByName(entity_list[0]).traverse( function ( object ) {
        if ( object.isMesh )
        {	
            material=object.material;
        }
    });

    const excludeKeyword ="mesh_";

    entity_list = entity_list.filter(n => !n.includes(excludeKeyword));

    gui.add( item, 'name', entity_list ).onChange( function () {

        UpdateItem();
	});

    let sub_gui;

    UpdateContent();;

    function UpdateContent()
    {  
        if (sub_gui) 
        {
            sub_gui.destroy();
        }


        sub_gui = new GUI();
        sub_gui.domElement.style.top = '53px';
        sub_gui.title(`屬性調整: ${item.name}`);
        const basicGui = sub_gui.addFolder("基礎參數 (Basic)");

        basicGui.addColor({ color: material.color.getHex() }, 'color')
        .name('顏色 (Color)')
        .onChange(v => material.color.set(v));

        if(material.roughness!=null)basicGui.add(material, 'roughness', 0, 1 ).name('粗糙度 (Roughness)');;
        if(material.metalness!=null)basicGui.add(material, 'metalness', 0, 1 ).name('金屬度 (Metalness)');
        if(material.transmission!=null)basicGui.add(material, 'transmission', 0, 1 ).name('穿透度 (Transmission)');
        if(material.ior!=null)basicGui.add(material, 'ior', 1, 2.4 ).name('折射率 (IOR)');
        if(material.reflectivity!=null)basicGui.add(material, 'reflectivity', 0, 1 ).name('反射率 (Reflectivity)');
        if(material.transparent!=null)basicGui.add(material, 'transparent').name('透明開啟 (Transparent)');
        if(material.opacity!=null)basicGui.add(material, 'opacity', 0, 1, 0.01).name('不透明度 (Opacity)');
        if(material.depthWrite!=null)basicGui.add(material, 'depthWrite').name('深度寫入 (DepthWrite)');

        if(material.map!=null)
        {
            const map_texture=material.map;
            const mapGui = sub_gui.addFolder("Map Parameter");
            mapGui.add(map_texture.repeat, "x", 0, 2000, 0.1).name("平鋪 X (Repeat)").onChange(() => map_texture.needsUpdate = true);
            mapGui.add(map_texture.repeat, "y", 0, 2000, 0.1).name("平鋪 Y (Repeat)").onChange(() => map_texture.needsUpdate = true);
            mapGui.add(map_texture.offset, "x", -1, 1, 0.01).name("偏移 X (Offset)").onChange(() => map_texture.needsUpdate = true);
            mapGui.add(map_texture.offset, "y", -1, 1, 0.01).name("偏移 Y (Offset)").onChange(() => map_texture.needsUpdate = true);
        }

        if(material.bumpMap!=null)
        {
            const bumpMap_texture=material.bumpMap;
            const bumpMapGui = sub_gui.addFolder("凹凸貼圖 (BumpMap Parameter)");
            bumpMapGui.add(bumpMap_texture.repeat, "x", 0, 2000, 0.1).name("平鋪 X (Repeat)").onChange(() => bumpMap_texture.needsUpdate = true);
            bumpMapGui.add(bumpMap_texture.repeat, "y", 0, 2000, 0.1).name("平鋪 Y (Repeat)").onChange(() => bumpMap_texture.needsUpdate = true);
            bumpMapGui.add(bumpMap_texture.offset, "x", -1, 1, 0.01).name("偏移 X (Offset)").onChange(() => bumpMap_texture.needsUpdate = true);
            bumpMapGui.add(bumpMap_texture.offset, "y", -1, 1, 0.01).name("偏移 Y (Offset)").onChange(() => bumpMap_texture.needsUpdate = true);
            bumpMapGui.add(material, "bumpScale", -100, 100, 0.01).name("凹凸強度").onChange(() => bumpMap_texture.needsUpdate = true);
        }


        const params = 
        {
            copyEtchingMaterialData: function() //InstEtchingMaterial(thisColor,thisRoughness,thisMetalness,thisReflectivity,isTransparent,thisOpacity,map_src,map_repeat,map_offset,bumpMap_src,bumpMap_repeat,bumpMap_scale)
            {
                const etchingMaterial_data = `${FetchHexColor(material)},${material.roughness},${material.metalness},${material.reflectivity},${material.transparent},${material.   opacity},"${formatToRelativePath(material.map.image.src)}",new THREE.Vector2(${material.map.repeat.x},${material.map.repeat.y}),new THREE.Vector2(${material.map.  offset.x},${material.map.offset.y}),"${formatToRelativePath(material.bumpMap.image.src)}",new THREE.Vector2(${material.bumpMap.repeat.x},${material.bumpMap.repeat.   y}),${material.bumpScale}`;

                // 調用剪貼簿 API
                navigator.clipboard.writeText(etchingMaterial_data).then(() => {
                    // 選做：給使用者一點視覺回饋
                    alert('【蝕刻材質參數已複製】\n' + etchingMaterial_data);
                }).catch(err => {
                    console.error('複製失敗', err);
                });
            },

        copyMaterialData: function() //InstMaterial(thisColor,thisRoughness,thisMetalness,thisTransmission,thisIor,thisReflectivity,isTransparent,thisOpacity,isDepthWrite)
        {
            const material_data = `${FetchHexColor(material)},${material.roughness},${material.metalness},${material.transmission},${material.ior},${material.reflectivity},${material.transparent},${material.opacity},${material.depthWrite}`;

            // 調用剪貼簿 API
            navigator.clipboard.writeText(material_data).then(() => {
                // 選做：給使用者一點視覺回饋
                alert('【基礎材質參數已複製】\n' + material_data);
            }).catch(err => {
                console.error('複製失敗', err);
            });
        }
        };

        sub_gui.add( params, 'copyEtchingMaterialData' ).name('Copy Params for InstEtchingMaterial');
        sub_gui.add( params, 'copyMaterialData' ).name('Copy Params for InstMaterial');
    }
}

function FetchHexColor(targetMaterial)
{
    const hex = targetMaterial.color.getHexString().toUpperCase();

    // 拼湊成你想要的格式
    const finalFormat = '0x' + hex;

    return finalFormat;
}

//材質球名稱搜尋Mesh
export function Material_Inspector_TypeB(thisScene) 
{
    const mainGui = new GUI();
    mainGui.title('材質檢查器B');

    // 🌟 用 Map 儲存不重複的材質，Key 是材質名稱(或UUID)，Value 是材質物件本身
    let material_map = new Map();

    // 1. 遍歷整個場景，搜集所有 Mesh 身上帶的材質球
    thisScene.traverse((child) => {
        if (child.isMesh && child.material) {
            // 如果一個 Mesh 套用多個材質(Material Array)，一併處理
            if (Array.isArray(child.material)) {
                child.material.forEach(mat => {
                    if (mat.name && mat.name !== "") {
                        material_map.set(mat.name, mat);
                    }
                });
            } else {
                if (child.material.name && child.material.name !== "") {
                    material_map.set(child.material.name, child.material);
                }
            }
        }
    });

    // 將收集到的材質球名稱轉為陣列列表
    let material_name_list = Array.from(material_map.keys());

    // 防呆：如果場景內完全沒有命名的材質球，塞入一個預設提示
    if (material_name_list.length === 0) {
        console.warn("⚠️ 場景中未偵測到命名的材質球！");
        return;
    }

    // 當前被選中的材質物件變數，預設選取列表中第一個
    let currentMaterial = material_map.get(material_name_list[0]);
    let selectorItem = { currentName: material_name_list[0] };

    // 2. 建立主選擇下拉選單
    mainGui.add(selectorItem, 'currentName', material_name_list)
        .name('選擇材質球')
        .onChange(function (selectedName) {
            currentMaterial = material_map.get(selectedName);
            UpdateContent(); // 當材質切換時，刷新下方的屬性面板
        });

    // 輔助函式：轉換顏色格式
    function FetchHexColor(targetMaterial) {
        if (!targetMaterial.color) return '0xFFFFFF';
        const hex = targetMaterial.color.getHexString().toUpperCase();
        return '0x' + hex;
    }

    // 輔助函式：防呆安全轉換路徑
    function formatToRelativePath(src) {
        if (!src) return "";
        try {
            const url = new URL(src);
            return url.pathname; // 唯讀取相對路徑部分 (例如 /textures/carbon.png)
        } catch (e) {
            return src;
        }
    }

    let sub_gui;
    UpdateContent(); // 初始呼叫，生成第一個材質的面板

    // 3. 動態渲染與更新材質屬性面板
    function UpdateContent() {  
        if (sub_gui) {
            sub_gui.destroy(); // 清除上一個材質的面板
        }

        sub_gui = new GUI();
        sub_gui.domElement.style.top = '53px';
        sub_gui.title(`屬性調整: ${selectorItem.currentName}`);

        const basicGui = sub_gui.addFolder("基礎參數 (Basic)");

        // 顏色動態雙向綁定
        basicGui.addColor({ color: currentMaterial.color ? currentMaterial.color.getHex() : 0xffffff }, 'color')
            .name('顏色 (Color)')
            .onChange(v => {
                if (currentMaterial.color) currentMaterial.color.set(v);
            });

        // 數值安全性驗證與防呆綁定
        if (currentMaterial.roughness !== undefined) basicGui.add(currentMaterial, 'roughness', 0, 1).name('粗糙度 (Roughness)');
        if (currentMaterial.metalness !== undefined) basicGui.add(currentMaterial, 'metalness', 0, 1).name('金屬度 (Metalness)');
        if (currentMaterial.transmission !== undefined) basicGui.add(currentMaterial, 'transmission', 0, 1).name('穿透度 (Transmission)');
        if (currentMaterial.ior !== undefined) basicGui.add(currentMaterial, 'ior', 1, 2.4).name('折射率 (IOR)');
        if (currentMaterial.reflectivity !== undefined) basicGui.add(currentMaterial, 'reflectivity', 0, 1).name('反射率 (Reflectivity)');
        if (currentMaterial.transparent !== undefined) basicGui.add(currentMaterial, 'transparent').name('透明開啟 (Transparent)');
        if (currentMaterial.opacity !== undefined) basicGui.add(currentMaterial, 'opacity', 0, 1, 0.01).name('不透明度 (Opacity)');
        if (currentMaterial.depthWrite !== undefined) basicGui.add(currentMaterial, 'depthWrite').name('深度寫入 (DepthWrite)');

        // 貼圖參數區 (Map)
        if (currentMaterial.map && currentMaterial.map.image) {
            const map_texture = currentMaterial.map;
            const mapGui = sub_gui.addFolder("顏色貼圖 (Map Parameter)");
            mapGui.add(map_texture.repeat, "x", 0, 2000, 0.1).name("平鋪 X (Repeat)").onChange(() => map_texture.needsUpdate = true);
            mapGui.add(map_texture.repeat, "y", 0, 2000, 0.1).name("平鋪 Y (Repeat)").onChange(() => map_texture.needsUpdate = true);
            mapGui.add(map_texture.offset, "x", -1, 1, 0.01).name("偏移 X (Offset)").onChange(() => map_texture.needsUpdate = true);
            mapGui.add(map_texture.offset, "y", -1, 1, 0.01).name("偏移 Y (Offset)").onChange(() => map_texture.needsUpdate = true);
        }

        // 凹凸貼圖參數區 (BumpMap)
        if (currentMaterial.bumpMap && currentMaterial.bumpMap.image) {
            const bumpMap_texture = currentMaterial.bumpMap;
            const bumpMapGui = sub_gui.addFolder("凹凸貼圖 (BumpMap Parameter)");
            bumpMapGui.add(bumpMap_texture.repeat, "x", 0, 2000, 0.1).name("平鋪 X (Repeat)").onChange(() => bumpMap_texture.needsUpdate = true);
            bumpMapGui.add(bumpMap_texture.repeat, "y", 0, 2000, 0.1).name("平鋪 Y (Repeat)").onChange(() => bumpMap_texture.needsUpdate = true);
            bumpMapGui.add(bumpMap_texture.offset, "x", -1, 1, 0.01).name("偏移 X (Offset)").onChange(() => bumpMap_texture.needsUpdate = true);
            bumpMapGui.add(bumpMap_texture.offset, "y", -1, 1, 0.01).name("偏移 Y (Offset)").onChange(() => bumpMap_texture.needsUpdate = true);
            if (currentMaterial.bumpScale !== undefined) {
                bumpMapGui.add(currentMaterial, "bumpScale", -100, 100, 0.01).name("凹凸強度").onChange(() => bumpMap_texture.needsUpdate = true);
            }
        }

        // 4. 複製參數行為定義
        const params = {
            copyEtchingMaterialData: function() {
                // 讀取貼圖與凹凸圖數據，如果沒有則給予預設空值防呆
                const mapSrc = (currentMaterial.map && currentMaterial.map.image) ? formatToRelativePath(currentMaterial.map.image.src) : "";
                const mapRepX = currentMaterial.map ? currentMaterial.map.repeat.x : 1;
                const mapRepY = currentMaterial.map ? currentMaterial.map.repeat.y : 1;
                const mapOffX = currentMaterial.map ? currentMaterial.map.offset.x : 0;
                const mapOffY = currentMaterial.map ? currentMaterial.map.offset.y : 0;

                const bumpSrc = (currentMaterial.bumpMap && currentMaterial.bumpMap.image) ? formatToRelativePath(currentMaterial.bumpMap.image.src) : "";
                const bumpRepX = currentMaterial.bumpMap ? currentMaterial.bumpMap.repeat.x : 1;
                const bumpRepY = currentMaterial.bumpMap ? currentMaterial.bumpMap.repeat.y : 1;
                const bumpScale = currentMaterial.bumpScale !== undefined ? currentMaterial.bumpScale : 0;

                const etchingMaterial_data = `${FetchHexColor(currentMaterial)},${currentMaterial.roughness ?? 0},${currentMaterial.metalness ?? 0},${currentMaterial.reflectivity ?? 0.5},${currentMaterial.transparent ?? false},${currentMaterial.opacity ?? 1},"${mapSrc}",new THREE.Vector2(${mapRepX},${mapRepY}),new THREE.Vector2(${mapOffX},${mapOffY}),"${bumpSrc}",new THREE.Vector2(${bumpRepX},${bumpRepY}),${bumpScale}`;

                navigator.clipboard.writeText(etchingMaterial_data).then(() => {
                    alert('【蝕刻材質參數已複製】\n' + etchingMaterial_data);
                }).catch(err => { console.error('複製失敗', err); });
            },

            copyMaterialData: function() {
                const material_data = `${FetchHexColor(currentMaterial)},${currentMaterial.roughness ?? 0},${currentMaterial.metalness ?? 0},${currentMaterial.transmission ?? 0},${currentMaterial.ior ?? 1.5},${currentMaterial.reflectivity ?? 0.5},${currentMaterial.transparent ?? false},${currentMaterial.opacity ?? 1},${currentMaterial.depthWrite ?? true}`;

                navigator.clipboard.writeText(material_data).then(() => {
                    alert('【基礎材質參數已複製】\n' + material_data);
                }).catch(err => { console.error('複製失敗', err); });
            },

            copyMaterialName: function() 
            {
                 const material_name = selectorItem.currentName;

                // 調用剪貼簿 API
                navigator.clipboard.writeText(material_name).then(() => {
                console.log('材質球名稱已複製到剪貼簿:', material_name);

                // 選做：給使用者一點視覺回饋
                alert('材質球名稱已複製！\n' + material_name);
                    }).catch(err => {
                    console.error('複製失敗', err);
                });
            },
        };

        // 將按鈕加入面板底部
        sub_gui.add(params, 'copyEtchingMaterialData').name('複製 InstEtchingMaterial 參數');
        sub_gui.add(params, 'copyMaterialData').name('複製 InstMaterial 參數');
        sub_gui.add(params, 'copyMaterialName').name('複製材質球名稱');
    }
}

//利用名稱尋找目標材質球並替換
export function ReplaceMaterial(thisScene, targetMaterialName, newMaterial) 
{
    let replaceCount = 0;

    // 1. 安全防呆：確保傳入的新材質有被命名，方便未來追蹤
    if (newMaterial && !newMaterial.name) {
        newMaterial.name = `${targetMaterialName}_replaced`;
    }

    // 2. 遍歷整個場景，尋找正在使用目標材質的 Mesh
    thisScene.traverse((child) => {
        if (child.isMesh && child.material) {
            
            // 情況 A：Mesh 套用了多重材質陣列 (Material Array)
            if (Array.isArray(child.material)) {

                console.log(child.material);
                child.material.forEach((mat, index) => {

                    
                    if (mat.name === targetMaterialName) {
                        child.material[index] = newMaterial;
                        replaceCount++;
                    }
                });
            } 
            // 情況 B：Mesh 使用單一標準材質
            else {
                if (child.material.name === targetMaterialName) {
                    child.material = newMaterial;
                    replaceCount++;
                }
            }
        }
    });

    // 3. 回報替換結果
    if (replaceCount > 0) {
        console.log(`✅ [材質替換成功] 已將名為 "${targetMaterialName}" 的材質，成功替換為新材質 "${newMaterial.name}"，共影響 ${replaceCount} 個幾何表面。`);
        return true;
    } else {
        console.warn(`⚠️ [材質替換警告] 在場景中沒有找到任何使用 "${targetMaterialName}" 的物件，未進行任何替換。`);
        return false;
    }
}

//搭配Material_Inpector使用
const material_param = {
	color:0xff9900,
    roughness:0.1,
    metalness:0.9,
    map_offset_x:0,
    map_offset_y:0,
    map_repeat_x:0,
    map_repeat_y:0, 
    bumpMap_offset_x:0,
    bumpMap_offset_y:0,
    bumpMap_repeat_x:0,
    bumpMap_repeat_y:0,
    bumpMap_scale:1,
    transparent:false,
    alphahash:false,
    opacity:1
};

//切換WebGPU架構後失去準確性，棄用
export function WebGLInspector(thisContainer, thisRenderer)
{
    thisContainer.appendChild(stats.dom);

    let info = document.createElement("div");
    info.setAttribute("id", "webglInfoPanel");

    info.style.cssText = `position:absolute;top:6%;left:0%;z-index: 99;color: rgba(0, 225, 255, 1);font-family: "Roboto", sans-serif;font-size: 15px;`;
    thisContainer.appendChild(info);

    var drawCalls=thisRenderer.info.render.calls;

    stats.update();

    document.getElementById("webglInfoPanel").textContent=`Draw Calls: ${drawCalls}`;
}

export function ToThreeEulerAngle(degree)
{
    let eulerAngle=Math.PI/180*degree;
    return eulerAngle;
}

export function LoadHDRWithPMREM(hdr_src,thisScene,thisRenderer) 
{
    new HDRLoader()
        .load( hdr_src, function ( texture ) {
    
        texture.mapping = THREE.EquirectangularReflectionMapping;
 
        const pmrem = new THREE.PMREMGenerator(thisRenderer);
        const envMap = pmrem.fromEquirectangular(texture).texture;  
        thisScene.environment = envMap; // PBR 使用的環境光

        texture.dispose();
        pmrem.dispose();
    
    } );
}

export function LoadUltraHDRForWebGPU(hdr_src,thisScene) 
{
    new UltraHDRLoader()
        .load( hdr_src, function ( texture ) {

        texture.mapping = THREE.EquirectangularReflectionMapping;
        //scene.background = texture;
        thisScene.environment = texture;

    } );
}

export function LerpFloat(current,target,ratio)
{
	let value;

	if(ratio>1)
	{
		ratio=1;
	}

	if(ratio<0)
	{
		ratio=0;
	}

	value=current+(target-current)*ratio;

	return value;
}

// 用來記錄每個物件目前正在執行的動畫取消函式
const activeAnimationsLerpVector3 = new WeakMap();

//可以利用duration來設定時間
export function LerpVector3(currentPos,targetPos,duration)
{
   // 0. 傳入值安全性檢查
    if (!currentPos || typeof currentPos !== 'object' || !targetPos || typeof targetPos !== 'object') {
        console.warn('LerpVector3: currentPos 與 targetPos 必須是有效的物件');
        return Promise.resolve(false);
    }

    // 1. 防禦性檢查：如果 duration <= 0，直接瞬移並結束
    if (duration <= 0) {
        currentPos.x = targetPos.x;
        currentPos.y = targetPos.y;
        currentPos.z = targetPos.z;
        return Promise.resolve(true);
    }

    // 2. 如果該物件已有正在執行的動畫，先呼叫舊動畫的 cancel
    if (activeAnimationsLerpVector3.has(currentPos)) {
        activeAnimationsLerpVector3.get(currentPos)();
    }

    return new Promise((resolve) => {
        const start = { x: currentPos.x, y: currentPos.y, z: currentPos.z };
        const end   = { x: targetPos.x, y: targetPos.y, z: targetPos.z };
        
        let frameId = null; // 將 frameId 變數區域化，防止被其他動畫覆蓋
        let t0 = null;

        // 定義取消邏輯
        const cancel = () => {
            if (frameId) cancelAnimationFrame(frameId);
            activeAnimationsLerpVector3.delete(currentPos);
            resolve(false); // 回傳 false 代表動畫被打斷
        };

        // 註冊當前物件的取消控制器
        activeAnimationsLerpVector3.set(currentPos, cancel);

        const animate = (now) => {
            if (!t0) t0 = now;

            const t = Math.min((now - t0) / duration, 1);
            const e = 1 - Math.pow(1 - t, 3); // Ease-Out Cubic

            currentPos.x = start.x + (end.x - start.x) * e;
            currentPos.y = start.y + (end.y - start.y) * e;
            currentPos.z = start.z + (end.z - start.z) * e;

            if (t < 1) {
                frameId = requestAnimationFrame(animate);
            } else {
                activeAnimationsLerpVector3.delete(currentPos);
                resolve(true); // 回傳 true 代表順利完成
            }
        };

        frameId = requestAnimationFrame(animate);
    });
    
}

/**
 * 取消指定物件當前正在執行的 Lerp 動畫
 */
export function stopLerpVector3(targetObj) {
    if (activeAnimationsLerpVector3.has(targetObj)) {
        activeAnimationsLerpVector3.get(targetObj)();
    }
}

export function ReturnRandomValue(max,min)
{
	return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function isMobile()//偵測是否為行動裝置
{
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function ReturnWorldPosition(target) 
{
  if (!target || typeof target.getWorldPosition !== 'function') {
    console.warn("[ReturnWorldPosition] 傳入的 target 無效或非 Object3D！", target);
    return new THREE.Vector3(); // 回傳預設原點 (0,0,0) 或 null，避免主流程崩潰
  }

  const worldPosition = new THREE.Vector3();

  // 若物體位置剛發生改變，未執行此步驟可能會拿到上一幀的舊座標
  target.updateWorldMatrix(true, false);
  target.getWorldPosition(worldPosition);

  return worldPosition;
}

export function ReturnModelCenter(target)
{
    let center= new THREE.Vector3();
    const box = new THREE.Box3();
    
    target.traverse((child) => {
        // 只計算有幾何體且可見的網格 (Mesh)
        if (child.isMesh && child.visible) {
            // 更新包圍盒
            child.geometry.computeBoundingBox();
    
            // 將該子物件的世界包圍盒合併
            const childBox = new THREE.Box3().copy(child.geometry.boundingBox);
            child.updateMatrixWorld(true);
            childBox.applyMatrix4(child.matrixWorld);
    
            box.union(childBox);
        }
    });
    
    // 現在顯示出來的 box 就會精準很多
    //const helper = new THREE.Box3Helper(Box, 0xffff00);
    //scene.add(helper);
    
    box.getCenter(center);

    return center;
}

export function ReturnModelSize(target)
{
    let size= new THREE.Vector3();
    const box = new THREE.Box3();
    
    target.traverse((child) => {
        // 只計算有幾何體且可見的網格 (Mesh)
        if (child.isMesh && child.visible) {
            // 更新包圍盒
            child.geometry.computeBoundingBox();
    
            // 將該子物件的世界包圍盒合併
            const childBox = new THREE.Box3().copy(child.geometry.boundingBox);
            child.updateMatrixWorld(true);
            childBox.applyMatrix4(child.matrixWorld);
    
            box.union(childBox);
        }
    });
    
    // 現在顯示出來的 box 就會精準很多
    //const helper = new THREE.Box3Helper(Box, 0xffff00);
    //scene.add(helper);
    
    box.getSize(size);

    return size;
}

export function SafeTraverse(root, callback) {
    if (!root) {
        console.warn("safeTraverse: root 物件不存在");
        return;
    }

    // 1. 檢查 children 是否合法，預防 traverse 內部報錯
    if (!Array.isArray(root.children)) {
        console.error("safeTraverse: 物件結構異常，children 屬性不合法", root);
        return;
    }

    // 2. 執行當前節點的回調 (加上 try-catch 確保單一節點出錯不影響全局)
    try {
        if (root) callback(root);
    } catch (e) {
        console.error(`執行節點 ${root.name || root.uuid} 的回調時出錯:`, e);
    }

    // 3. 關鍵：複製一份 children 陣列再進行遞迴
    // 這能防止在 callback 內部執行 remove() 或 add() 時導致原始索引偏移
    const childrenToTraverse = [...root.children];

    for (const child of childrenToTraverse) {
        // 4. 防禦性檢查：略過 children 陣列中的 undefined 或 null
        if (child) {
            SafeTraverse(child, callback);
        } else {
            console.warn(`在物件 ${root.name || 'unnamed'} 的子層中發現空節點，已自動略過。`);
        }
    }
}

function formatToRelativePath(fullUrl) 
{
    try {
        // 使用 URL 類別解析字串
        const urlObj = new URL(fullUrl);
        
        // urlObj.pathname 會得到 "/textures/Leather.png"
        // 我們去掉最前面的斜線，並加上 ./
        const relativePath = '.' + urlObj.pathname;
        
        return relativePath;
    } catch (e) {
        // 如果傳入的不是完整 URL（例如已經是相對路徑），則直接回傳原值
        return fullUrl;
    }
}

export const WaitForSeconds = (sec) => new Promise(resolve => setTimeout(resolve, sec*1000)); 

//使用範例(以秒為單位)
//async function test()
//{
//	num++;
//	_test_words.textContent = `${num}`;
//	await FX.WaitForSeconds(1);
//	test();
//}

export async function WaitUntilWithTimeout(conditionFn, timeout = 5, checkInterval = 0.01) // 每 10ms 檢查一次，避免佔用過多 CPU
{ 
    const startTime = Date.now();  
    // 只要條件不成立，就一直「等一下再檢查」 

    while (!conditionFn()) 
    {
        if (Date.now() - startTime > timeout*1000) 
        { 
            throw new Error("等待超時了！"); 
        } 

        await new Promise(r => setTimeout(r, checkInterval*1000)); 
    }
}

//使用範例(若要修改傳入參數，以秒為單位)
/*
let isDataLoaded=false;

async function test()
{
	_test_words.textContent = `開始`;
	await FX.WaitUntilWithTimeout(() => isDataLoaded === true); 
	_test_words.textContent = `結束`;
}

// 模擬 4.9 秒後資料載入完成
setTimeout(() => { isDataLoaded = true; }, 4900);

test();*/

// 範例：等待某個變數變成 true，設定超時為 10 秒，每 0.1秒 檢查一次
/*
await WaitUntilWithTimeout(
    () => window.someDataLoaded === true, 
    10, // 這是新的 timeout (10秒)
    0.1    // 這是新的 checkInterval (100ms)
);
*/

//影子工具
export let shadowGroup;
let shadowCamera;
let renderTarget;
let plane, fillPlane, cameraHelper;
let depthMaterial, shadowPlaneMaterial, fillPlaneMaterial;

export let shadow_setting = {
    shadow: { blur: 1, darkness: 0.1, opacity: 1 },
    plane: { color: '#ffffff', opacity: 1 },
    showWireframe: false
};

let PLANE_WIDTH = 100;
let PLANE_HEIGHT = 100;
let CAMERA_HEIGHT = 50;//必須高於模型，否則看不到


//若要修改必須設定在InitWebGPUShadow之前
export function UpdateShadowSpcaceSize({ground_width=100,ground_height=100,camera_height=50}= {})
{
    PLANE_WIDTH = ground_width;
    PLANE_HEIGHT = ground_height;
    CAMERA_HEIGHT = camera_height;
}

// 客製化方法
/* 
InitWebGPUShadow(scene, {
     shadow: { blur: 2.5, darkness: 0.05 },
     plane: { color: '#000000', opacity: 0.5 }
});

*/ 

export function InitWebGPUShadow(scene, customSetting = {}) 
{	

    // 【核心關鍵】將外部傳進來的自訂設定，融合/覆寫到預設的 shadow_setting 中
    if (customSetting.shadow) Object.assign(shadow_setting.shadow, customSetting.shadow);
    if (customSetting.plane) Object.assign(shadow_setting.plane, customSetting.plane);
    if (customSetting.hasOwnProperty('showWireframe')) shadow_setting.showWireframe = customSetting.showWireframe;

    shadowGroup = new THREE.Group();
    shadowGroup.position.y = 0;
    scene.add( shadowGroup );

    renderTarget = new THREE.RenderTarget( 512, 512, { depthBuffer: true } );
    renderTarget.texture.generateMipmaps = false;

    // 【核心關鍵】加入這兩行，讓貼圖放大時自動進行平滑漸層模糊，打碎網格
    renderTarget.texture.minFilter = THREE.LinearFilter;
    renderTarget.texture.magFilter = THREE.LinearFilter;

    const planeGeometry = new THREE.PlaneGeometry( PLANE_WIDTH, PLANE_HEIGHT ).rotateX( Math.PI / 2 );

    // 1. 深度材質（TSL 版本）
    depthMaterial = new THREE.NodeMaterial();
    const alphaDepth = float( 1 ).sub( depth ).mul( shadow_setting.shadow.darkness );
    depthMaterial.colorNode = vec3( 0 );
    depthMaterial.opacityNode = alphaDepth;
    depthMaterial.depthTest = false;
    depthMaterial.depthWrite = false;

    // 2. 模糊影子地板材質（TSL 版本）
    shadowPlaneMaterial = new THREE.NodeMaterial();
    shadowPlaneMaterial.transparent = true;
    shadowPlaneMaterial.depthWrite = false;

    // 完美發揮 WebGPU 原生高斯模糊
    const blurredShadow = gaussianBlur( texture( renderTarget.texture ), shadow_setting.shadow.blur, 8, { premultipliedAlpha: false } );
    shadowPlaneMaterial.colorNode = vec3( 0 );
    shadowPlaneMaterial.opacityNode = blurredShadow.a.mul( shadow_setting.shadow.opacity );

    plane = new THREE.Mesh( planeGeometry, shadowPlaneMaterial );
    plane.renderOrder = 1;
    plane.scale.y = - 1;
    plane.scale.z = - 1;
    shadowGroup.add( plane );

    // 3. 地板底色補色面
    fillPlaneMaterial = new THREE.NodeMaterial();
    fillPlaneMaterial.transparent = true;
    fillPlaneMaterial.depthWrite = false;
    fillPlaneMaterial.colorNode = new THREE.Color( shadow_setting.plane.color );
    fillPlaneMaterial.opacityNode = shadow_setting.plane.opacity;
    fillPlane = new THREE.Mesh( planeGeometry, fillPlaneMaterial );
    fillPlane.rotateX( Math.PI );
    shadowGroup.add( fillPlane );

    // 4. 正投影影子相機
    shadowCamera = new THREE.OrthographicCamera( - PLANE_WIDTH / 2, PLANE_WIDTH / 2, PLANE_HEIGHT / 2, - PLANE_HEIGHT / 2, 0, CAMERA_HEIGHT );
    shadowCamera.rotation.x = Math.PI / 2;
    shadowGroup.add( shadowCamera );
}


export function UpdateWebGPUShadow(renderer, scene) 
{
    // 【優化】後台錄製前，先隱藏影子地板與補色地板，避免自己拍到自己
    plane.visible = false;
    fillPlane.visible = false;
    
    const initialBackground = scene.background;
    scene.background = null;

    const prevOverride = scene.overrideMaterial;
    scene.overrideMaterial = depthMaterial;

    const initialAutoClear = renderer.autoClear;
    renderer.autoClear = true;

    const initialClearAlpha = renderer.getClearAlpha ? renderer.getClearAlpha() : undefined;
    if ( initialClearAlpha !== undefined ) renderer.setClearAlpha( 0 );

    // 執行第一階段：渲染影子深度
    renderer.setRenderTarget( renderTarget );
    renderer.clear();
    renderer.render( scene, shadowCamera );

    scene.overrideMaterial = prevOverride;
    renderer.setRenderTarget( null );
    renderer.autoClear = initialAutoClear;
    if ( initialClearAlpha !== undefined ) renderer.setClearAlpha( initialClearAlpha );
    scene.background = initialBackground;

    plane.visible = true;
    fillPlane.visible = true;
}

//USDZ生成工具
export async function USDZ_GLB_Exporter(scene)
{
   // 統一的純檔案下載函式
    function downloadFile(buffer, filename) {
        const blob = new Blob([buffer], { type: 'application/octet-stream' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename; // 確保只是純下載
        link.click();
        
        // 釋放記憶體
        URL.revokeObjectURL(link.href);
    }

    const params = {
        // 1. 純下載 USDZ 檔案
        exportUSDZ: async function() {
            const exporterUSDZ = new USDZExporter();
            const arraybufferUSDZ = await exporterUSDZ.parseAsync(scene); 
            downloadFile(arraybufferUSDZ, 'asset.usdz');
        },

        // 2. 純下載 GLB 檔案
        exportGLB: function() {
            const exporterGLB = new GLTFExporter();
            exporterGLB.parse(
                scene,
                function (result) {
                    downloadFile(result, 'asset.glb');
                },
                function (error) {
                    console.error('GLB 匯出錯誤:', error);
                },
                { binary: true } // 輸出 GLB 必備
            );
        }
    };

    // 初始化 GUI
    const gui = new GUI();
    gui.title('模型生成器');
    gui.add(params, 'exportUSDZ').name('Download USDZ');
    gui.add(params, 'exportGLB').name('Download GLB');
    gui.open();
}


//使用<model-viewer>
//需插入標籤<script type="module" src="https://ajax.googleapis.com/ajax/libs/model-viewer/4.3.1/model-viewer.min.js"></script>
//或 import 'https://ajax.googleapis.com/ajax/libs/model-viewer/4.3.1/model-viewer.min.js';
export async function LoadXRSceneEvent(glb,usdz,placement,thisBtn)
{
    try {

        thisBtn.disabled = true;//防重複連擊

        FXUI.InstLoadingEffect_Type_B(true);

        function ResetButton()
        {
            thisBtn.disabled = false;
            FXUI.InstLoadingEffect_Type_B(false);
        }

        const userAgent = navigator.userAgent || navigator.vendor || window.opera;

        // 1. 【核心修改】獨立偵測瀏覽器底層是否支援 WebXR AR（不論它是 Android 還是 Quest 眼鏡）
        const supportsWebXRAr = navigator.xr && typeof navigator.xr.isSessionSupported === 'function'? await navigator.xr.isSessionSupported('immersive-ar'):false;

        // 2. 確保它是 Android 手機/平板
        const isAndroid = /android/i.test(userAgent);

        // 3. 確保它是 iOS 裝置（iPhone/iPad）且支援 Apple AR Quick Look
        const isIOS = /iPad|iPhone|iPod/.test(userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const isSafariAr = isIOS && document.createElement('a').relList.supports('ar');

        // 4. 偵測是否被困在 LINE / FB 等內建瀏覽器中
        const isUAWithInApp = /Line|FBAN|FBAV|Instagram|MicroMessenger/i.test(userAgent);

        // 5. 偵測是否為 Meta Quest 裝置 (包含 Quest 2/3/Pro)

        const isQuest = /Quest/i.test(userAgent);

        // 🚨 【終極嚴格判定修正】：只要「支援 WebXR AR」或者「支援 iOS Safari AR」，就放行！

        if (!supportsWebXRAr && !isSafariAr)
        {
            // 情境 A：如果是真正的手機，但卡在 LINE 內建瀏覽器
            if (isUAWithInApp)
            {
                if (isIOS)
                {
                    alert("To launch the 3D spatial AR camera, please tap the '...' icon in the top right and select 'Open in Safari'.");
                }

                else
                {
                    // Android 強制跳出 LINE 到 Chrome
                    const currentUrl = window.location.href.replace(/https?:\/\//, '');
                    window.location.href = `intent://${currentUrl}#Intent;scheme=https;package=com.android.chrome;end;`;
                }

                ResetButton();

                return; // 🎯 攔截
            }

       

            // 情境 B：真正的 PC 電腦、Mac、或是完全不支援 AR 的舊手機

            alert("Oops! Your current device or browser doesn't support augmented reality. For the best AR experience, please visit this page using Safari on iOS or Chrome on Android mobile devices.");

            InstARQRModal.Show(window.location.href); // 提供 QR CODE

            ResetButton();

            return; // 🎯 一刀切斷

        }



        // 🌟 1. 這裡必須加 await！讓兩者非同步平行/依序下載，並取得各自的加密 Blob 網址

        const ghostGLB  = await GhostLinkFunction(glb);

        const ghostUSDZ = await GhostLinkFunction(usdz);



        // 🌟 2. 兩個記憶體網址都準備好了，開始動態建立標籤

        const mv = document.createElement('model-viewer');

        mv.src = ghostGLB;                                     // 餵入加密 GLB

        mv.setAttribute('ios-src', `${ghostUSDZ}#canonicalWebPageURL=https://yourdomain.com`); // 餵入加密 USDZ + 防偷分享

        mv.setAttribute('ar', '');

        mv.setAttribute('ar-modes', 'scene-viewer quick-look webxr');

        mv.setAttribute('ar-placement', placement);



        // 讓標籤在網頁上隱形

        Object.assign(mv.style, { position: 'fixed', width: '0px', height: '0px', opacity: '0' });

        document.body.appendChild(mv);



        // 🌟 3. 標籤載入記憶體完成後，立刻一擊入魂開啟相機

        mv.addEventListener('load', () => {

            ResetButton();

            if (mv.canActivateAR) 
            {
                mv.activateAR();
            } 

            else 
            {
                alert("您的裝置不支援空間 AR 展示");
                mv.remove();
            }

        });


        // 🌟 4. 防禦機制：使用者關閉 AR 相機回到網頁時，自動銷毀標籤，並作廢記憶體網址（極度安全）
        mv.addEventListener('ar-status', (event) => {

            if (event.detail.status === 'not-presenting') {

                mv.remove();
                URL.revokeObjectURL(ghostGLB);  // 釋放記憶體，網址當場報廢
                URL.revokeObjectURL(ghostUSDZ); // 釋放記憶體，網址當場報廢

            }
        });

    } 
    
    catch (error) 
    {
        alert("AR 核心引擎啟動失敗");
    }
} 

export async function GhostLinkFunction(target) {
    try {
        const response = await fetch(target);
        if (!response.ok) throw new Error("檔案載入失敗");
        const arrayBuffer = await response.arrayBuffer();

        // 🌟 修正：自動根據副檔名判定 Mime Type，防止 Android/iOS 混淆
        let mimeType = 'model/gltf-binary'; // 預設為 GLB 格式
        if (target.includes('.usdz')) {
            mimeType = 'model/vnd.usdz+zip'; // 如果是 usdz 則改為 iOS 格式
        }

        const blob = new Blob([arrayBuffer], { type: mimeType });
        const ghostURL = URL.createObjectURL(blob);

        return ghostURL; // 正確回傳字串

    } catch (e) {
        console.error(e);
        throw e; // 拋出錯誤讓外部 catch 捕捉
    }
}

export const InstARQRModal = {
    // 內部狀態，用來確保不重複初始化
    isInitialized: false,

    // 1. 自動注入 CSS 與 HTML 結構
    init() {
        if (this.isInitialized) return;

        // 🌟 注入 CSS 樣式 (契合 Siri 霓虹暗色調)
        const style = document.createElement('style');
        style.textContent = `
            .qr-modal {
                display: none; 
                position: fixed;
                z-index: 99999; /* 確保壓在最上層 */
                left: 0; top: 0; width: 100vw; height: 100vh;
                background-color: rgba(10, 11, 22, 0.65);
                backdrop-filter: blur(15px);
                -webkit-backdrop-filter: blur(15px); /* 相容 Safari */
                align-items: center;
                justify-content: center;
                opacity: 0;
                transition: opacity 0.3s ease;
            }
            .qr-modal.active {
                display: flex;
                opacity: 1;
            }
            .qr-modal-content {
                background: rgba(20, 21, 38, 0.9);
                color: #ffffff;
                padding: 35px 30px;
                border-radius: 24px;
                width: 90%; max-width: 380px;
                text-align: center;
                box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6), inset 0 0 0 1px rgba(255, 255, 255, 0.12);
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                transform: scale(0.9);
                transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
            }
            .qr-modal.active .qr-modal-content {
                transform: scale(1);
            }
            .qr-modal-content h3 { 
                margin: 0 0 12px 0; 
                color: #00f0ff; 
                font-size: 20px;
                letter-spacing: 0.5px;
            }
            .qr-modal-content p { 
                font-size: 13.5px; 
                color: #b0b3c6; 
                line-height: 1.6; 
                margin: 0 0 20px 0;
            }
            .qr-close {
                position: absolute;
                top: 15px; right: 20px;
                font-size: 28px; font-weight: 300; 
                color: #8e92a7; cursor: pointer;
                line-height: 1;
                transition: color 0.2s ease;
            }
            .qr-close:hover { color: #ffffff; }
            .qr-code-placeholder {
                background: #ffffff; 
                padding: 16px; 
                border-radius: 16px;
                display: inline-block;
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
            }
            .qr-code-placeholder img { 
                width: 180px; height: 180px; 
                display: block; 
            }
        `;
        document.head.appendChild(style);

        // 🌟 注入 HTML 結構
        const modalHtml = `
            <div id="qrModal" class="qr-modal">
                <div class="qr-modal-content">
                    <span class="qr-close">&times;</span>
                    <p>We detected that you are currently browsing on a computer. Please scan the QR Code below with your <b>iPhone (Safari)</b> or <b>Android (Chrome)</b> camera to view the <b>interactive AR effects</b> on your phone!</p>
                    <div class="qr-code-placeholder">
                        <img id="qrImage" src="" alt="Scan for AR">
                    </div>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', modalHtml);

        // 🌟 綁定關閉事件
        const modal = document.getElementById("qrModal");
        const closeBtn = modal.querySelector(".qr-close");

        closeBtn.onclick = () => this.Hide();
        
        // 點擊磨砂玻璃背景也能關閉
        modal.onclick = (e) => {
            if (e.target === modal) this.Hide();
        };

        this.isInitialized = true;
    },

    // 2. 顯示彈窗（外部呼叫）
    Show(thisLink) {
        if (!this.isInitialized) this.init();

        const modal = document.getElementById("qrModal");
        const qrImage = document.getElementById("qrImage");

        // 即時抓取當前網址，並利用免費 API 生成 QR Code
        const currentEncodedUrl = encodeURIComponent(thisLink);
        qrImage.src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${currentEncodedUrl}`;

        // 動畫顯示
        modal.classList.add("active");
    },

    // 3. 隱藏彈窗
    Hide() {
        const modal = document.getElementById("qrModal");
        if (modal) {
            modal.classList.remove("active");
        }
    }
};

/*
Polygon Mesh+ReturnBufferGeometry加入某組合件，自身座標變為(0,0,0)，導致相對位置發生錯誤，
可利用此腳本修正。
*/
export function ResetBufferGeometryPosition(thisName, parent) 
{
	let target = scene.getObjectByName("BufferGeometry_" + thisName);
	target.position.set(-1 * parent.position.x, -1 * parent.position.y, -1 * parent.position.z);
}


// 建立一個模組層級的變數，用來暫存全域唯一實例
let globalGuiInstance = null;
let globalTransformControl = null;
let globalDummy = null;
let globalKeyDownHandler = null;
let globalCameraFrameId = null; // 【新增】用來儲存 requestAnimationFrame 的 ID

export function Hierarchy(target,thisCamera,thisScene,thisRenderer,thisControls) 
{
    // 1. 注入樣式&控制按鍵
    SetupCSSStyle();
    InstControllerBtn();
    let current_btn_status="move";

    // 2. DOM 容器建立與防重複
    let panel = document.getElementById('hierarchy-panel');
    let listContainer = document.getElementById('hierarchy-list');

    // 確保網頁中只有一個階層面板
    if (!panel) {
        panel = document.createElement('div');
        panel.id = 'hierarchy-panel';
        panel.innerHTML = '<div class="hierarchy-title">Hierarchy</div><div id="hierarchy-list"></div>';
        document.body.appendChild(panel);
        listContainer = document.getElementById('hierarchy-list');
    } else {
        listContainer = document.getElementById('hierarchy-list');
        listContainer.innerHTML = ''; // 清空舊列表
    }

    // 移入 lil-gui 樣式微調
    let guiContainer = document.querySelector('.lil-gui');

    if (guiContainer) {
        guiContainer.style.zIndex = '10000'; // 確保高於 hierarchy-panel (999)
    }

    let currentActiveItem = null;
    
    // ==========================================
    // 3. 資源單例化（Singleton Pattern）防止重複生成
    // ==========================================

    // 在初始化新 loop 前，先確實殺掉舊的 requestAnimationFrame Loop
    if (globalCameraFrameId) {
        cancelAnimationFrame(globalCameraFrameId);
        globalCameraFrameId = null;
    }
    
    // A. 處理 TransformControls
    if (globalTransformControl) {
        thisScene.remove(globalTransformControl.getHelper());
        globalTransformControl.dispose();
    }

    const control = new TransformControls(thisCamera, thisRenderer.domElement);
    globalTransformControl = control;
    
    control.addEventListener('dragging-changed', (event) => {
        thisControls.enabled = !event.value; // 拖曳時禁用軌道控制器
    });

    thisScene.add(control.getHelper());

    // B. 處理 Dummy 代理物件
    if (globalDummy) {
        thisScene.remove(globalDummy);
    }

    const dummy = new THREE.Object3D();
    globalDummy = dummy;
    thisScene.add(dummy);

    const worldPosition = new THREE.Vector3();
    const worldQuaternion = new THREE.Quaternion();
    const worldScale = new THREE.Vector3();

    let activeModel = null; 
    let originalParent = null; 

    // 將控制軸綁定到模型的幾何中心
    function AttachToCenter(model) 
    {
        if (activeModel) DetachCenter();

        activeModel = model;
        originalParent = model.parent || thisScene;
        model.matrixWorld.decompose(worldPosition, worldQuaternion, worldScale);

        // 同步位置幾何中心
        dummy.position.copy(ReturnModelCenter(model));
        dummy.quaternion.copy(worldQuaternion);
        dummy.scale.copy(worldScale); 
        dummy.updateMatrixWorld(); 

        // 綁定層級
        dummy.attach(model);
        control.attach(dummy);

        // 更新面板
        UpdateTransformInspector(model);
        UpdateMaterialInspector(model);
    }

    // 安全解除選取
    function DetachCenter() 
    {
        if (!activeModel) return;

        control.removeEventListener('change', UpdateRotationDisplay);
        control.detach();
        originalParent.attach(activeModel); 

        activeModel = null;
        originalParent = null;

        ResetInspectorsToDefault();
    }

    // ==========================================
    // 4. GUI 面板單例化與管理
    // ==========================================
    if (globalGuiInstance) {
        globalGuiInstance.destroy();
    }

    const gui = new GUI({ title: '物件屬性編輯器' });
    globalGuiInstance = gui;
    
    const guiDom = gui.domElement;
    guiDom.style.position = 'fixed';
    guiDom.style.top = '10px';
    guiDom.style.right = '10px';
    guiDom.style.zIndex = '9999';
    guiDom.style.width = '300px';

    const cameraFolder = gui.addFolder('相機視角 (Camera and Controls)');
    cameraFolder.open(); // 讓主資料夾展開

    const camera_data = 
    {
        copyCameraPositionData: function() 
        {
            const camera_position = `${camera_controls_params.camera_x},${camera_controls_params.camera_y},${camera_controls_params.camera_z}`;

            // 調用剪貼簿 API
            navigator.clipboard.writeText(camera_position).then(() => {
                console.log('座標已複製到剪貼簿:', camera_position);

                // 選做：給使用者一點視覺回饋
                alert('座標已複製！\n' + camera_position);
            }).catch(err => {
                console.error('複製失敗', err);
            });
        },

        copyControlsTargetData: function() 
        {
            const controls_target = `${camera_controls_params.controlsTarget_x},${camera_controls_params.controlsTarget_y},${camera_controls_params.controlsTarget_z}`;

            // 調用剪貼簿 API
            navigator.clipboard.writeText(controls_target).then(() => {
                console.log('座標已複製到剪貼簿:', controls_target);

                // 選做：給使用者一點視覺回饋
                alert('座標已複製！\n' + controls_target);
            }).catch(err => {
                console.error('複製失敗', err);
            });
        }
    };

    const CameraTransform = cameraFolder.addFolder( 'Camera Position' );
    CameraTransform.open(); // 讓這個子資料夾展開

    CameraTransform.add( camera_controls_params, 'camera_x').listen();

    CameraTransform.add( camera_controls_params, 'camera_y').listen();

    CameraTransform.add( camera_controls_params, 'camera_z').listen();

    CameraTransform.add( camera_data, 'copyCameraPositionData' ).name('Copy Camera Position');

    const ControlsTransform = cameraFolder.addFolder( 'ControlsTarget Position' );
    ControlsTransform.open(); // 讓這個子資料夾展開

    ControlsTransform.add( camera_controls_params, 'controlsTarget_x').listen();

    ControlsTransform.add( camera_controls_params, 'controlsTarget_y').listen();

    ControlsTransform.add(camera_controls_params, 'controlsTarget_z').listen();

    ControlsTransform.add( camera_data, 'copyControlsTargetData' ).name('Copy Controls Target');

    function FetchCameraPivotPosition()
    {
        globalCameraFrameId = requestAnimationFrame(FetchCameraPivotPosition);

        camera_controls_params.camera_x=thisCamera.position.x.toFixed(3);
        camera_controls_params.camera_y=thisCamera.position.y.toFixed(3);
        camera_controls_params.camera_z=thisCamera.position.z.toFixed(3);

        camera_controls_params.controlsTarget_x=thisControls.target.x.toFixed(3);
        camera_controls_params.controlsTarget_y=thisControls.target.y.toFixed(3);
        camera_controls_params.controlsTarget_z=thisControls.target.z.toFixed(3);
    }

    FetchCameraPivotPosition();

    const transformFolder = gui.addFolder('物件座標與角度 (Transform)');
    const materialFolder = gui.addFolder('材質屬性調整 (Material)');
    
    transformFolder.open();
    materialFolder.open();

    function ResetInspectorsToDefault() 
    {
        transformFolder.children.slice().forEach(c => c.destroy());
        materialFolder.children.slice().forEach(c => c.destroy());

        transformFolder.add({ msg: '請從左側選擇物件' }, 'msg').name('狀態').disable();
        materialFolder.add({ msg: '請從左側選擇物件' }, 'msg').name('狀態').disable();
    }
    
    ResetInspectorsToDefault();

    // ==========================================
    // 5. Transform 核心邏輯
    // ==========================================
    let transformControllers = {};

    function UpdateTransformInspector(model) 
    {
        if (!model) return;
        const targetToTrack = dummy; 
        const WorldPos = { x: 0, y: 0, z: 0 };

        const transform_params = {
            copyPositionData: function() {
                const currentWorldPos = new THREE.Vector3();
                model.getWorldPosition(currentWorldPos);
                const formattedPos = `${currentWorldPos.x.toFixed(4)}, ${currentWorldPos.y.toFixed(4)}, ${currentWorldPos.z.toFixed(4)}`;
                navigator.clipboard.writeText(formattedPos).then(() => {
                    alert('【位置參數已複製】\n' + formattedPos);
                }).catch(err => console.error('複製失敗', err));
            },

            copyRotationData: function() {
                const currentRotDeg = {
                    x: THREE.MathUtils.radToDeg(targetToTrack.rotation.x).toFixed(2),
                    y: THREE.MathUtils.radToDeg(targetToTrack.rotation.y).toFixed(2),
                    z: THREE.MathUtils.radToDeg(targetToTrack.rotation.z).toFixed(2)
                };
                const formattedRot = `${currentRotDeg.x},${currentRotDeg.y},${currentRotDeg.z}`;
                navigator.clipboard.writeText(formattedRot).then(() => {
                    alert('【角度參數已複製】\n' + formattedRot);
                }).catch(err => console.error('複製失敗', err));
            }
        };

        transformFolder.children.slice().forEach(c => c.destroy());
        transformControllers = {};

        // A. Position 控制器
        const posFolder = transformFolder.addFolder('位置 (Position)');
        transformControllers.px = posFolder.add(targetToTrack.position, 'x').name('ModelCenter X').listen().onChange(() => SyncDummyToModel());
        transformControllers.py = posFolder.add(targetToTrack.position, 'y').name('ModelCenter Y').listen().onChange(() => SyncDummyToModel());
        transformControllers.pz = posFolder.add(targetToTrack.position, 'z').name('ModelCenter Z').listen().onChange(() => SyncDummyToModel());

        posFolder.add(WorldPos, 'x').name('World X').listen();
        posFolder.add(WorldPos, 'y').name('World Y').listen();
        posFolder.add(WorldPos, 'z').name('World Z').listen();
        posFolder.add(transform_params, 'copyPositionData').name('Copy World Position');
        posFolder.open();

        // B. Rotation 控制器
        const rotFolder = transformFolder.addFolder('旋轉 (Rotation)');
        const rotDeg = {
            x: THREE.MathUtils.radToDeg(targetToTrack.rotation.x),
            y: THREE.MathUtils.radToDeg(targetToTrack.rotation.y),
            z: THREE.MathUtils.radToDeg(targetToTrack.rotation.z)
        };

        transformControllers.rx = rotFolder.add(rotDeg, 'x').name('X (Pitch)').listen().onChange(v => {
            targetToTrack.rotation.x = THREE.MathUtils.degToRad(v);
            SyncDummyToModel();
        });
        transformControllers.ry = rotFolder.add(rotDeg, 'y').name('Y (Yaw)').listen().onChange(v => {
            targetToTrack.rotation.y = THREE.MathUtils.degToRad(v);
            SyncDummyToModel();
        });
        transformControllers.rz = rotFolder.add(rotDeg, 'z').name('Z (Roll)').listen().onChange(v => {
            targetToTrack.rotation.z = THREE.MathUtils.degToRad(v);
            SyncDummyToModel();
        });
        rotFolder.add(transform_params, 'copyRotationData').name('Copy Rotation');
        rotFolder.open();

        // C. Scale 控制器
        const scaleFolder = transformFolder.addFolder('縮放 (Scale)');
        transformControllers.sx = scaleFolder.add(targetToTrack.scale, 'x', 0.001, 100).name('X').listen().onChange(() => SyncDummyToModel());
        transformControllers.sy = scaleFolder.add(targetToTrack.scale, 'y', 0.001, 100).name('Y').listen().onChange(() => SyncDummyToModel());
        transformControllers.sz = scaleFolder.add(targetToTrack.scale, 'z', 0.001, 100).name('Z').listen().onChange(() => SyncDummyToModel());
        scaleFolder.open();

        function SyncDummyToModel() {
            targetToTrack.updateMatrixWorld();
            model.getWorldPosition(worldPosition);
            WorldPos.x = worldPosition.x;
            WorldPos.y = worldPosition.y;
            WorldPos.z = worldPosition.z;
        }

        // 初始化一次世界座標
        SyncDummyToModel();

        // 避免重複監聽
        control.removeEventListener('change', UpdateRotationDisplay);
        control.addEventListener('change', UpdateRotationDisplay);
    }

    function UpdateRotationDisplay() 
    {
        if (!activeModel || !transformControllers.rx) return;
        transformControllers.rx.setValue(THREE.MathUtils.radToDeg(dummy.rotation.x), false);
        transformControllers.ry.setValue(THREE.MathUtils.radToDeg(dummy.rotation.y), false);
        transformControllers.rz.setValue(THREE.MathUtils.radToDeg(dummy.rotation.z), false);
    }

    // ==========================================
    // 6. Material 核心邏輯
    // ==========================================
    function UpdateMaterialInspector(selectedTarget) {
        materialFolder.children.slice().forEach(c => c.destroy());

        let material = null;
        selectedTarget.traverse((object) => {
            if (object.isMesh && object.material) {   
                material = object.material;
            }
        });

        if (!material) {
            materialFolder.add({ msg: "此物件無可調整材質" }, 'msg').name('提示').disable();
            return;
        }

        const basicGui = materialFolder.addFolder("基礎參數 (Basic)");
        basicGui.addColor({ color: material.color.getHex() }, 'color')
            .name('顏色 (Color)')
            .onChange(v => material.color.set(v));

        if (material.roughness !== undefined) basicGui.add(material, 'roughness', 0, 1).name('粗糙度');
        if (material.metalness !== undefined) basicGui.add(material, 'metalness', 0, 1).name('金屬度');
        if (material.transmission !== undefined) basicGui.add(material, 'transmission', 0, 1).name('穿透度');
        if (material.ior !== undefined) basicGui.add(material, 'ior', 1, 2.4).name('折射率');
        if (material.reflectivity !== undefined) basicGui.add(material, 'reflectivity', 0, 1).name('反射率');
        if (material.transparent !== undefined) basicGui.add(material, 'transparent').name('透明開啟');
        if (material.opacity !== undefined) basicGui.add(material, 'opacity', 0, 1, 0.01).name('不透明度');
        if (material.depthWrite !== undefined) basicGui.add(material, 'depthWrite').name('深度寫入');
        basicGui.open();

        // 輔助防禦：formatToRelativePath 若未定義時的降級處理
        const formatPath = (path) => {
            if (typeof formatToRelativePath === 'function') return formatToRelativePath(path);
            return path;
        };

        if (material.map) {
            const map_texture = material.map;
            const mapGui = materialFolder.addFolder("主要貼圖 (Map)");
            mapGui.add(map_texture.repeat, "x", 0, 2000, 0.1).name("平鋪 X").onChange(() => map_texture.needsUpdate = true);
            mapGui.add(map_texture.repeat, "y", 0, 2000, 0.1).name("平鋪 Y").onChange(() => map_texture.needsUpdate = true);
            mapGui.add(map_texture.offset, "x", -1, 1, 0.01).name("偏移 X").onChange(() => map_texture.needsUpdate = true);
            mapGui.add(map_texture.offset, "y", -1, 1, 0.01).name("偏移 Y").onChange(() => map_texture.needsUpdate = true);
        }

        if (material.bumpMap) {
            const bumpMap_texture = material.bumpMap;
            const bumpMapGui = materialFolder.addFolder("凹凸貼圖 (BumpMap)");
            bumpMapGui.add(bumpMap_texture.repeat, "x", 0, 2000, 0.1).name("平鋪 X").onChange(() => bumpMap_texture.needsUpdate = true);
            bumpMapGui.add(bumpMap_texture.repeat, "y", 0, 2000, 0.1).name("平鋪 Y").onChange(() => bumpMap_texture.needsUpdate = true);
            bumpMapGui.add(bumpMap_texture.offset, "x", -1, 1, 0.01).name("偏移 X").onChange(() => bumpMap_texture.needsUpdate = true);
            bumpMapGui.add(bumpMap_texture.offset, "y", -1, 1, 0.01).name("偏移 Y").onChange(() => bumpMap_texture.needsUpdate = true);
            bumpMapGui.add(material, "bumpScale", -100, 100, 0.01).name("凹凸強度");
        }

        const params = {
            copyEtchingMaterialData: function() {
                const mapPath = material.map?.image?.src ? `"${formatPath(material.map.image.src)}"` : '"none"';
                const mapRepeatX = material.map?.repeat?.x ?? 1;
                const mapRepeatY = material.map?.repeat?.y ?? 1;
                const mapOffsetX = material.map?.offset?.x ?? 0;
                const mapOffsetY = material.map?.offset?.y ?? 0;

                const bumpPath = material.bumpMap?.image?.src ? `"${formatPath(material.bumpMap.image.src)}"` : '"none"';
                const bumpRepeatX = material.bumpMap?.repeat?.x ?? 1;
                const bumpRepeatY = material.bumpMap?.repeat?.y ?? 1;
                const bumpScale = material.bumpScale ?? 0;

                const etchingMaterial_data = `${FetchHexColor(material)},${material.roughness},${material.metalness},${material.reflectivity},${material.transparent},${material.opacity},${mapPath},new THREE.Vector2(${mapRepeatX},${mapRepeatY}),new THREE.Vector2(${mapOffsetX},${mapOffsetY}),${bumpPath},new THREE.Vector2(${bumpRepeatX},${bumpRepeatY}),${bumpScale}`;

                navigator.clipboard.writeText(etchingMaterial_data).then(() => {
                    alert('【蝕刻材質參數已複製】\n' + etchingMaterial_data);
                }).catch(err => console.error('複製失敗', err));
            },

            copyMaterialData: function() {
                const material_data = `${FetchHexColor(material)},${material.roughness ?? 0},${material.metalness ?? 0},${material.transmission ?? 0},${material.ior ?? 1.5},${material.reflectivity ?? 0.5},${material.transparent ?? false},${material.opacity ?? 1},${material.depthWrite ?? true}`;

                navigator.clipboard.writeText(material_data).then(() => {
                    alert('【基礎材質參數已複製】\n' + material_data);
                }).catch(err => console.error('複製失敗', err));
            }
        };

        materialFolder.add(params, 'copyEtchingMaterialData').name('Copy Params (Etching)');
        materialFolder.add(params, 'copyMaterialData').name('Copy Params (Basic)');
    }

    // ==========================================
    // 7. Hierarchy 渲染
    // ==========================================
    SafeTraverse(target, (object) => {
        if (
            object.isLight || 
            object.isCamera || 
            object.isGridHelper || 
            object.isTransformControls || 
            !object.visible ||
            object.name === "TransformControls" ||
            object === dummy // 避免把代理 dummy 顯示在選單中
        ) { 
            return;
        }

        const item = document.createElement('div');
        item.className = 'hierarchy-item';
        
        const objName = object.name || `${object.type} (${object.uuid.substring(0, 5)})`;
        item.innerText = objName;

        item.addEventListener('click', () => {
            if (currentActiveItem !== item) {
                if (currentActiveItem) currentActiveItem.classList.remove('active');

                if(!currentActiveItem)
                {
                    switch(current_btn_status)
                    {
                        case "move":

                        document.getElementById("move_btn").classList.add("active");

                        break;

                        case "rotate":

                        document.getElementById("rotate_btn").classList.add("active");

                        break;

                        case "scale":

                        document.getElementById("scale_btn").classList.add("active");

                        break;
                    }
                }
                
                item.classList.add('active');
                currentActiveItem = item;
                AttachToCenter(object); 
            } 
            else {
                DetachCenter(); 
                currentActiveItem.classList.remove('active');
                currentActiveItem = null;  
                ResetControllerBtn();   
            }
        });

        listContainer.appendChild(item);
    });

    if (listContainer.children.length === 0) {
        listContainer.innerHTML = '<div style="color:#888; font-style:italic;">場景中無可用模型</div>';
    }

    // ==========================================
    // 8. 快捷鍵事件安全綁定（防範重複註冊）
    // ==========================================
    if (globalKeyDownHandler) {
        window.removeEventListener('keydown', globalKeyDownHandler);
    }

    const handleKeyDown = (event) => {
        // 當使用者在 GUI 的 input 中輸入數值時，不觸發快捷鍵切換控制軸模式
        if (document.activeElement.tagName === 'INPUT') return;

        switch (event.key) {
            case 'q': control.setSpace(control.space === 'local' ? 'world' : 'local'); break;
            case 'w': control.setMode('translate'); break;
            case 'e': control.setMode('rotate'); break;
            case 'r': control.setMode('scale'); break;
            case '+': control.setSize(control.size + 0.1); break;
            case '-': control.setSize(Math.max(control.size - 0.1, 0.1)); break;
        }
    };
    
    globalKeyDownHandler = handleKeyDown;
    window.addEventListener('keydown', handleKeyDown);

    // ==========================================
    // 9. 【最佳實踐】生命週期釋放（Cleanup Function）
    // ==========================================
    // 讓呼叫此腳本的外部程式（如 React/Vue 組件卸載時）可以完全清除資源
    return function destroy() {
        DetachCenter();

        // 【修正】安全清除無窮渲染迴圈，防止記憶體洩漏
        if (cameraFrameId) {
            cancelAnimationFrame(cameraFrameId);
        }

        if (globalKeyDownHandler) {
            window.removeEventListener('keydown', globalKeyDownHandler);
            globalKeyDownHandler = null;
        }

        if (globalGuiInstance) {
            globalGuiInstance.destroy();
            globalGuiInstance = null;
        }

        if (globalTransformControl) {
            thisScene.remove(globalTransformControl.getHelper());
            globalTransformControl.dispose();
            globalTransformControl = null;
        }

        if (globalDummy) {
            thisScene.remove(globalDummy);
            globalDummy = null;
        }

        const panel = document.getElementById('hierarchy-panel');
        if (panel) panel.remove();
    };

    function SetupCSSStyle()
    {
        const linkId = 'material-symbols-open-with';
    
        // 防重複載入機制：如果已經載入過就不再重複建立
        if (!document.getElementById(linkId))
        {
            const link = document.createElement('link');
            link.id = linkId;
            link.rel = 'stylesheet';
            link.href = 'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200';
            document.head.appendChild(link);
        }

        const existingStyle = document.getElementById('threejs-editor-ui-styles');
        if (existingStyle) return;

        const style = document.createElement('style');
        style.id = 'threejs-editor-ui-styles'; 
        style.textContent = `
            #hierarchy-panel {
                position: absolute;
                top: 10px;
                left: 10px;
                width: 250px;
                height: calc(100vh - 20px);
                background: rgba(30, 30, 30, 0.9);
                color: #ffffff;
                font-family: sans-serif;
                padding: 10px;
                box-sizing: border-box;
                overflow-y: auto;
                border-radius: 8px;
                z-index: 999; 
                border: 1px solid #444;
            }

            #hierarchy-panel::-webkit-scrollbar {
                width: 6px;
            }
            #hierarchy-panel::-webkit-scrollbar-track {
                background: rgba(0, 0, 0, 0.1);
                border-radius: 8px;
            }
            #hierarchy-panel::-webkit-scrollbar-thumb {
                background: rgba(255, 255, 255, 0.15);
                border-radius: 3px;
                transition: background 0.2s;
            }
            #hierarchy-panel::-webkit-scrollbar-thumb:hover {
                background: rgba(255, 255, 255, 0.3);
            }

            .hierarchy-item {
                padding: 6px 8px;
                margin: 4px 0;
                background: #2a2a2a;
                cursor: pointer;
                border-radius: 4px;
                font-size: 13px;
                transition: background 0.2s;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
                user-select: none;
                -webkit-user-select: none;
            }

            .hierarchy-item:hover {
                background: #3a3a3a;
            }

            .hierarchy-item.active {
                background: #007acc; 
                font-weight: bold;
            }

            .hierarchy-title {
                font-size: 16px;
                font-weight: bold;
                margin-bottom: 10px;
                border-bottom: 1px solid #555;
                padding-bottom: 5px;
                user-select: none;
                -webkit-user-select: none;
            }

            #controller_panel
			{
				position: absolute;
				left: 50%;
				bottom: 10px;
				width: 50%;
				height: 60px;
				transform: translate(-50%,0%);
				display: flex;
				justify-content: center;
                z-index: 999; 
			}

			.controller_btn
			{
				width: 60px;
				height: 60px;
				cursor: pointer;
                border-radius: 4px;
				margin: 0 6px;
                display: flex;
				justify-content: center;
                flex-direction:column;
                text-align:center;
			}

            .material-symbols-outlined 
            {
              font-variation-settings:
              'FILL' 0,
              'wght' 200,
              'GRAD' 0,
              'opsz' 24;
               font-size: 36px;
            }

            .controller_btn:hover .material-symbols-outlined 
			{
				color: #007baf;
			}

            .controller_btn.active .material-symbols-outlined 
			{
				color: #007baf;
			}
        `;
        document.head.appendChild(style);
    }

    function InstControllerBtn()
    {
        // 【修正】防重複建立底部面板
        let btnHolder = document.getElementById("controller_panel");
        if (btnHolder) {
            btnHolder.innerHTML = ''; // 清空重新綁定事件
        } else {
            btnHolder = document.createElement('div');
            btnHolder.id = "controller_panel";
            document.body.appendChild(btnHolder);
        }
      
        const btnDiv_01 = document.createElement( 'div' );
        btnDiv_01.className = "controller_btn";
        btnDiv_01.id = "direction_btn";
        btnHolder.appendChild(btnDiv_01);

        const btnDiv_02 = document.createElement( 'div' );
        btnDiv_02.className = "controller_btn";
        btnDiv_02.id = "move_btn";
        btnHolder.appendChild(btnDiv_02);

        const btnDiv_03 = document.createElement( 'div' );
        btnDiv_03.className = "controller_btn";
        btnDiv_03.id = "rotate_btn";
        btnHolder.appendChild(btnDiv_03);

        const btnDiv_04 = document.createElement( 'div' );
        btnDiv_04.className = "controller_btn";
        btnDiv_04.id = "scale_btn";
        btnHolder.appendChild(btnDiv_04);

        const btnIcon_01 = document.createElement( 'span' );
        btnIcon_01.className = "material-symbols-outlined";
        btnIcon_01.textContent = "language";
        btnDiv_01.appendChild(btnIcon_01);

        const btnIcon_02 = document.createElement( 'span' );
        btnIcon_02.className = "material-symbols-outlined";
        btnIcon_02.textContent = "open_with";
        btnDiv_02.appendChild(btnIcon_02);

        const btnIcon_03 = document.createElement( 'span' );
        btnIcon_03.className = "material-symbols-outlined";
        btnIcon_03.textContent = "360";
        btnDiv_03.appendChild(btnIcon_03);

        const btnIcon_04 = document.createElement( 'span' );
        btnIcon_04.className = "material-symbols-outlined";
        btnIcon_04.textContent = "zoom_out_map";
        btnDiv_04.appendChild(btnIcon_04);
    
        btnDiv_01.addEventListener("pointerdown", () => {
            
            if(!activeModel)
            {
                alert("未選擇零件");
                return;
            }

            control.setSpace(control.space === 'local' ? 'world' : 'local');
            btnIcon_01.textContent = control.space === 'local' ? 'token' : "language";
        
        });

        btnDiv_02.addEventListener("pointerdown", () => {
            
            if(!activeModel)
            {
                alert("未選擇零件");
                return;
            }

            ResetControllerBtn();
            btnDiv_02.classList.add("active");
            control.setMode('translate');
            current_btn_status="move";

        });

        btnDiv_03.addEventListener("pointerdown", () => {
        
            if(!activeModel)
            {
                alert("未選擇零件");
                return;
            }

            ResetControllerBtn();
            btnDiv_03.classList.add("active");
            control.setMode('rotate');
            current_btn_status="rotate";

        });

        btnDiv_04.addEventListener("pointerdown", () => {
    
            if(!activeModel)
            {
                alert("未選擇零件");
                return;
            }

            ResetControllerBtn();
            btnDiv_04.classList.add("active");
            control.setMode('scale');
            current_btn_status="scale";
        
        });
    }

    function ResetControllerBtn() 
    {
		document.querySelectorAll(".controller_btn").forEach(btn => btn.classList.remove("active"));
	}
}

export function SmoothUpdateRotation(target,targetDegree,axis,rpm)
{		
	switch(axis)
	{
		case "x":target.rotation.x += (THREE.MathUtils.degToRad(targetDegree) - target.rotation.x) * rpm;break;
		case "y":target.rotation.y += (THREE.MathUtils.degToRad(targetDegree) - target.rotation.y) * rpm;break;
		case "z":target.rotation.z += (THREE.MathUtils.degToRad(targetDegree) - target.rotation.z) * rpm;break;
	}
}

///Outline效果工具
export function SetupOutlinePass({edgeStrength_value=3.0,edgeGlow_value=0.5,edgeThickness_value=1.0,pulsePeriod_value=5,visibleEdgeColor_value=0x00dbff,hiddenEdgeColor_value=0x007a8e,thisScene=null,thisCamera=null,thisRenderer=null}= {}) 
{
    const edgeStrength = uniform( edgeStrength_value );
    const edgeGlow = uniform( edgeGlow_value );
    const edgeThickness = uniform( edgeThickness_value );
    const pulsePeriod = uniform( pulsePeriod_value );
    const visibleEdgeColor = uniform( new THREE.Color( visibleEdgeColor_value ) );
    const hiddenEdgeColor = uniform( new THREE.Color( hiddenEdgeColor_value ) );

    outlinePass = outline( thisScene, thisCamera, {
        selectedObjects,
        edgeGlow,
        edgeThickness
    });

    const { visibleEdge, hiddenEdge } = outlinePass;

    const period = time.div( pulsePeriod ).mul( 2 );
    const osc = oscSine( period ).mul( .5 ).add( .5 ); // osc [ 0.5, 1.0 ]

    const outlineColor = visibleEdge.mul( visibleEdgeColor ).add( hiddenEdge.mul( hiddenEdgeColor ) ).mul( edgeStrength );
    const outlinePulse = pulsePeriod.greaterThan( 0 ).select( outlineColor.mul( osc ), outlineColor );

    const scenePass = pass( thisScene, thisCamera );

                    // 2. 將 3D 模型顏色與 Outline 顏色相加
    const finalColor = scenePass.rgb.add( outlinePulse.rgb );

                // 3. 計算正確的 Alpha 通道（取 float 純量）：
    // 有模型 (scenePass.a) 或 有輪廓 (visibleEdge / hiddenEdge) 時顯示為 1，其餘背景區域為 0 (透明透出 CSS)
    const outlineAlpha = visibleEdge.r.add( hiddenEdge.r ).clamp( 0.0, 1.0 );
    const finalAlpha = scenePass.a.max( outlineAlpha );

    // 輸出 
    renderPipeline = new THREE.RenderPipeline( thisRenderer );
    renderPipeline.outputNode = vec4( finalColor, finalAlpha );
}

export function SetOutlineEffect( target ) 
{
    if(target)
    {
        selectedObjects = [];
        selectedObjects.push( target );
        outlinePass.selectedObjects=selectedObjects;
    }

    else
    {
        outlinePass.selectedObjects = [];
    }
}

///X-Ray效果工具
let xrayModule;
let xrayOpacity=0.3;   
let xrayMeshes = [];   

export function SetupXRayEffectModule(target,newOpacity)
{
    xrayModule= target ;
    xrayOpacity=newOpacity;
    xrayMeshes = [];   // 換模型時重新收集
}

export function SetXRayMode(target)
{
    if (!xrayModule) return;
    
    if (xrayMeshes.length === 0)
    {
        SafeTraverse(xrayModule, (o) => {
            if (!o.isMesh) return;
            o.material = o.material.clone();
            o.material.userData.orig = {
                opacity: o.material.opacity,
                transparent: o.material.transparent,
            };
            xrayMeshes.push(o);
        });
    }

    for (const mesh of xrayMeshes) {
        const m = mesh.material;
        const on = target && mesh !== target;
        m.opacity = on ? xrayOpacity : m.userData.orig.opacity;
        m.transparent = on ? true : m.userData.orig.transparent;
        m.depthWrite = !on;
        m.needsUpdate = true;
    }
}

///轉場效果工具
let transitionPass;
let isSceneTransitioning = false;
export let currentSceneIndex = 0;

export let mesh_list=[]=[{ current:null, next:null}];
export let material_list = [];

const progressNode = uniform(0.0);
const thresholdNode = uniform(0.1);
const useTextureNode = uniform(1);

//擴充範例
//FX.mesh_list[0]={current:housingMesh_current,next:housingMesh_next};
//FX.mesh_list[1]={current:housingMesh_current_01,next:housingMesh_next_01};

export function SetupTransitionModule(thisScene,sceneNext,thisCamera,thisRenderer,transitionTextrue_src)
{
    const pass_current = pass(thisScene, thisCamera);
	const pass_next    = pass(sceneNext, thisCamera);

	const loader = new THREE.TextureLoader();
	const transition_texture = loader.load(transitionTextrue_src);
	const transition_textureNode   = new THREE.TextureNode(transition_texture);

	renderPipeline = new THREE.RenderPipeline(thisRenderer);

	transitionPass = transition(
		pass_current,
		pass_next,
		transition_textureNode,
		progressNode,
		thresholdNode,
		useTextureNode
	);

    renderPipeline = new THREE.RenderPipeline( thisRenderer );
    renderPipeline.outputNode = transitionPass;
	progressNode.value = 1.0;
}

export function SceneTransitionEffect(targetIndex) 
{
	if (isSceneTransitioning || targetIndex === currentSceneIndex) return;
	isSceneTransitioning = true;

	gsap.killTweensOf(progressNode);

    for(let i=0;i<mesh_list.length;i++)
    {
        mesh_list[i].next.material=material_list[i][targetIndex];
    }

	progressNode.value = 1.0;
	renderPipeline.render();

	gsap.to(progressNode, {
		value: 0.0,
		duration: 1.5,
		ease: 'power2.inOut',
		onComplete: () => {
			currentSceneIndex = targetIndex;
			
            for(let i=0;i<mesh_list.length;i++)
            {
                mesh_list[i].current.material=material_list[i][targetIndex];
            }

			progressNode.value = 0.0;
			isSceneTransitioning = false;
			console.log(`轉場成功！目前顯示 Scene ${currentSceneIndex + 1}`);
		}
	});
}


export function  SceneFocusInEffect(thisScene,thisCamera,thisRenderer,thisDuration = 5) 
{
    return new Promise((resolve) => {
        let isEffectActive = true;
        let frameAnimId = null;
        let renderPipeline = null;

        // --- 1. TSL Uniforms 動態控制參數 ---
        const focusDistance = uniform(0.1);      // 初始焦距（極近處失焦）
        const focusRange = uniform(8.0);         // 擴大清晰景深過渡帶
        const transitionProgress = uniform(1.0); // 1.0 模糊, 0.0 清晰

        // --- 2. 建構高品質雙重 Pass 模糊 ---
        const scenePass = pass(thisScene, thisCamera);
        const sceneColor = scenePass.getTextureNode();
        const sceneViewZ = scenePass.getViewZNode();

        const blurPass1 = boxBlur(sceneColor, { size: uniform(6.0), separation: uniform(1.5) });
        const sceneBlurred = boxBlur(blurPass1, { size: uniform(6.0), separation: uniform(1.5) });

        // --- 3. 景深計算數學曲線 ---
        const depthDiff = sceneViewZ.abs().sub(focusDistance).abs();
        const rawBlurFactor = smoothstep(0.0, focusRange, depthDiff);
        const smoothBlurFactor = rawBlurFactor.mul(rawBlurFactor);
        const finalBlurFactor = smoothBlurFactor.mul(transitionProgress);

        // --- 4. 混合與輸出 Pipeline ---
        const dofPass = mix(sceneColor, sceneBlurred, finalBlurFactor);
        const outputPass = renderOutput(dofPass);
        const fxaaPass = fxaa(outputPass);

        renderPipeline = new THREE.RenderPipeline(thisRenderer);
        renderPipeline.outputNode = fxaaPass;

        // --- 5. 動畫迴圈管理 ---
        const renderLoop = () => {
            if (isEffectActive && renderPipeline) {
                renderPipeline.render();
                frameAnimId = requestAnimationFrame(renderLoop);
            }
        };

        // 啟動轉場專用渲染迴圈
        renderLoop();

        // --- 6. GSAP 轉場動畫 ---
        const targetFocusDistance = 8.0;

        gsap.to(focusDistance, {
            value: targetFocusDistance,
            duration: thisDuration,
            ease: "power3.out"
        });

        gsap.to(focusRange, {
            value: 12.0,
            duration: thisDuration,
            ease: "power2.out"
        });

        gsap.to(transitionProgress, {
            value: 0.0,
            duration: thisDuration,
            ease: "power2.inOut",
            onComplete: () => {
            // 停止獨立迴圈
            isEffectActive = false;
            if (frameAnimId) cancelAnimationFrame(frameAnimId);
            
                // 安全釋放 WebGPU Pipeline 記憶體
                if (renderPipeline) {
                    renderPipeline.dispose();
                    renderPipeline = null;
                }
            
                // 完成 Promise 通知外部主程式
                resolve();
            }
        });
    });
}

///Bloom效果工具
export function SetupBloomPass(thisScene,thisCamera,thisRenderer,thisThreshold=1,thisStrength=1,thisRadius=1)
{
    renderPipeline = new THREE.RenderPipeline( thisRenderer );
	const scenePass = pass( thisScene, thisCamera );
	const scenePassColor = scenePass.getTextureNode( 'output' ).toInspector( 'Color' );
	const bloomPass = bloom( scenePassColor ).toInspector( 'Bloom' );
	renderPipeline.outputNode = scenePassColor.add( bloomPass );

    bloomPass.threshold.value = thisThreshold;//輝光門檻值，0.6代表亮度超過 60% 的像素才會被濾出來進行光暈處理
	bloomPass.strength.value = thisStrength;//輝光強度
	bloomPass.radius.value = thisRadius;//輝光擴散半徑 (Radius)
}


///Raycaster事件工具

// 最後一次點擊的螢幕座標與 canvas，給 ColorPickerPopup 等 UI 決定出現位置用
let lastRaycastPointer = null;   // { clientX, clientY }
let lastRaycastElement = null;   // renderer.domElement

export function SetupRaycasterEvent(thisScene,thisCamera,thisRenderer)
{
    const domElement = thisRenderer.domElement;
    lastRaycastElement = domElement;

    // 用於紀錄按下的位置，過濾拖曳/旋轉視角的誤觸
    let startX = 0;
    let startY = 0;

    // 移動超過 6px 視為拖曳，不執行 Raycast
    const DRAG_THRESHOLD = 6; 

    function OnPointerDown(event) 
    {
        startX = event.clientX;
        startY = event.clientY;
    }

    function OnPointerUp(event) 
    {
        //判斷是否為拖曳 (例如用戶正在用 OrbitControls 旋轉視角)
        const deltaX = Math.abs(event.clientX - startX);
        const deltaY = Math.abs(event.clientY - startY);

        if (deltaX > DRAG_THRESHOLD || deltaY > DRAG_THRESHOLD) {
          return; // 正在拖曳/旋轉，忽略點擊
        }

        // 記錄點擊位置（event.detail.pointer 也帶出去，外部可自行使用）
        lastRaycastPointer = { clientX: event.clientX, clientY: event.clientY };

        //正確計算 Normalized Device Coordinates (NDC)
        const rect = domElement.getBoundingClientRect();
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        // 更新射線
        raycaster.setFromCamera(pointer, thisCamera);

        // 5. 修正：傳入陣列 [thisScene] 或 thisScene.children
        const intersects = raycaster.intersectObjects(thisScene.children, true);

        if (intersects.length > 0) 
        {
            const hitObject = intersects[0].object;
  
            ///發送事件，用來觸發自定義事件
            window.dispatchEvent(new CustomEvent('Select', { 
              detail: { selectedTarget: hitObject, pointer: lastRaycastPointer }
            }));
        }

        else 
        {
			///發送事件，用來取消自定義事件
            window.dispatchEvent(new CustomEvent('Deselect'));
		}
    }

    // 綁定事件
    domElement.addEventListener('pointerdown', OnPointerDown);
    domElement.addEventListener('pointerup', OnPointerUp);

    // 6. 回傳 Cleanup 函式，防止記憶體洩漏 (用於元件卸載時)
    return function cleanup() 
    {
        domElement.removeEventListener('pointerdown', OnPointerDown);
        domElement.removeEventListener('pointerup', OnPointerUp);
    };
}

///Explode Effect事件工具
let explode_module_parts=[];
let default_position_list=[];
let explodeFrameAnim = null;
let explode_distance=0;
let explode_center=new THREE.Vector3(0,0,0);
let explode_ratio=1;

export function ExplodeEffect(isExploded)
{
    // 關鍵防護：如果上一段動畫還沒跑完，先取消它！避免雙重 Loop 加速發狂
    if (explodeFrameAnim) 
    {
      cancelAnimationFrame(explodeFrameAnim);
      explodeFrameAnim = null;
    }
    
    const renderLoop= () =>
    {
        // 檢查是否動畫已達終點，若是則直接結束，不註冊下一幀
        if ((isExploded && explode_distance >= 100) || (!isExploded && explode_distance <= 0)) 
        {
            explodeFrameAnim = null;
            return; 
        }

        // 更新距離
        if (isExploded && explode_distance < 100) explode_distance++;
        if (!isExploded && explode_distance > 0) explode_distance--;

        for(let i=0;i<explode_module_parts.length;i++)
        {
            explode_module_parts[i].position.set(
                explode_center.x+(default_position_list[i].x-explode_center.x)*explode_ratio*explode_distance,
                explode_center.y+(default_position_list[i].y-explode_center.y)*explode_ratio*explode_distance,
                explode_center.z+(default_position_list[i].z-explode_center.z)*explode_ratio*explode_distance
            );
        }

        explodeFrameAnim = requestAnimationFrame(renderLoop);
    };

    renderLoop();
}

export function SetupExplodeEffectModule(target,center=new THREE.Vector3(0,0,0),ratio=1)
{
    explode_center=center;
    explode_ratio=ratio;

    //每次初始化前強制清空陣列，避免舊模型殘留
    explode_module_parts = [];
    default_position_list = [];

    for(let i=0;i<target.children.length;i++)
    {
        explode_module_parts.push(target.children[i]);
        default_position_list.push(ReturnModelCenter(target.children[i]).clone());
    }
}

///Explode Slider Effect事件工具

///預設樣式說明：
/// 1. 樣式插在 <head> 最前面 —— 頁面 CSS / fx_ui.css 用相同選擇器（如 .explode-deck）就能覆蓋，不需要 !important
///    （不用 :where()，否則權重為 0，會被頁面的 * { margin:0; padding:0; } reset 蓋掉）
/// 2. 常用參數都開成 CSS 變數，可在頁面 CSS 或 options.cssVars 設定，例如：
///      #render-container .explode-deck { --explode-bottom: 80px; --explode-width: 400px; }
///
/// 可用變數（括號內為預設值）：
///   位置   --explode-left (37.5%，有 container 時 50%)  --explode-bottom (30px)  --explode-top (30px，top-center 用)
///          --explode-inset (30px，bottom-left / bottom-right 用)  --explode-z (10)
///   尺寸   --explode-width (600px)  --explode-max-width (75% - 32px，有 container 時 100% - 32px)
///          --explode-padding (20px 40px)  --explode-gap (15px)  --explode-radius (4px)
///   外觀   --panel-bg  --border-color  --explode-blur (15px)
///   文字   --explode-font ('Space Mono', monospace)  --explode-font-size (0.7rem)  --text-dim
///   滑桿   --explode-track-height (4px)  --explode-track-color  --explode-thumb-size (20px)
///          --explode-thumb-border (4px solid #111)  --accent-color  --accent-glow
const EXPLODE_SLIDER_CSS = `
.explode-deck {
    position: fixed;
    left: var(--explode-left, 37.5%);
    bottom: var(--explode-bottom, 30px);
    transform: translateX(-50%);
    width: var(--explode-width, 600px);
    max-width: var(--explode-max-width, calc(75% - 32px));
    box-sizing: border-box;
    background: var(--panel-bg, rgba(10, 10, 10, 0.18));
    backdrop-filter: blur(var(--explode-blur, 15px));
    -webkit-backdrop-filter: blur(var(--explode-blur, 15px));
    border: 1px solid var(--border-color, rgba(255, 255, 255, 0.1));
    padding: var(--explode-padding, 20px 40px);
    border-radius: var(--explode-radius, 4px);
    display: flex; flex-direction: column; gap: var(--explode-gap, 15px);
    z-index: var(--explode-z, 10);
}
/* 有指定 container 時：以 container 為基準（container 需為 position: relative / absolute） */
.explode-deck.in-container {
    position: absolute;
    left: var(--explode-left, 50%);
    max-width: var(--explode-max-width, calc(100% - 32px));
}
/* 預設版位 data-position */
.explode-deck[data-position="top-center"] {
    top: var(--explode-top, 30px); bottom: auto;
}
.explode-deck[data-position="bottom-left"] {
    left: var(--explode-inset, 30px); transform: none;
}
.explode-deck[data-position="bottom-right"] {
    left: auto; right: var(--explode-inset, 30px); transform: none;
}
.explode-deck .slider-header {
    display: flex; justify-content: space-between;
    font-family: var(--explode-font, 'Space Mono', monospace);
    font-size: var(--explode-font-size, 0.7rem);
    color: var(--text-dim, rgba(255, 255, 255, 0.6));
    text-transform: uppercase;
}
.explode-deck input[type=range] {
    -webkit-appearance: none; appearance: none;
    width: 100%; height: var(--explode-track-height, 4px); margin: 0;
    background: var(--explode-track-color, rgba(255, 255, 255, 0.1));
    outline: none; border-radius: 2px;
}
.explode-deck input[type=range]::-webkit-slider-thumb {
    -webkit-appearance: none; appearance: none;
    width: var(--explode-thumb-size, 20px); height: var(--explode-thumb-size, 20px);
    background: var(--accent-color, #ffffff);
    cursor: pointer; border-radius: 50%;
    box-shadow: 0 0 15px var(--accent-glow, rgba(255, 59, 48, 0.5));
    border: var(--explode-thumb-border, 4px solid #111);
}
.explode-deck input[type=range]::-moz-range-thumb {
    /* Firefox 的 thumb 尺寸不含邊框，扣掉左右邊框讓兩邊看起來一樣大 */
    width: calc(var(--explode-thumb-size, 20px) - 8px); height: calc(var(--explode-thumb-size, 20px) - 8px);
    background: var(--accent-color, #ffffff);
    cursor: pointer; border-radius: 50%;
    box-shadow: 0 0 15px var(--accent-glow, rgba(255, 59, 48, 0.5));
    border: var(--explode-thumb-border, 4px solid #111);
}`;

// 建立進度條並初始化爆炸效果

let explodeGroup = null;
let explodeSliderUI = null;

/**
 * 建立爆炸圖 slider
 *
 * 新寫法（options 物件）：
 *   FX.SetupExplodeSliderModule(main_model, {
 *       strength: 1.0,                    // 爆炸強度（預設 1.5）
 *       title: "Exploded View",           // 標題（預設 "Exploded View Analysis"）
 *       container: threeContainer,        // 放在哪個元素裡並以它置中（預設 document.body，以整個視窗定位）
 *       position: "bottom-center",        // bottom-center / top-center / bottom-left / bottom-right
 *       className: "my-explode",          // 額外加的 class，給頁面 CSS 指定用（可用空白分隔多個）
 *       cssVars: { "--explode-bottom": "80px", "--explode-width": "400px" },  // 直接設定 CSS 變數
 *       injectCSS: true,                  // false = 不注入預設樣式，樣式全部寫在 fx_ui.css
 *       cssStyle: EXPLODE_SLIDER_CSS      // 改用整份自訂樣式
 *   });
 *
 * 舊寫法仍可使用：
 *   FX.SetupExplodeSliderModule(main_model, 1.0, "Exploded View", threeContainer);
 *
 * @returns {HTMLInputElement} slider 元素（slider.closest(".explode-deck") 可取得整個面板）
 */
export function SetupExplodeSliderModule(group, options = {}, ...legacyArgs)
{
    // 相容舊寫法：(group, strength, title, container, cssStyle)
    if (typeof options !== "object" || options === null)
    {
        const [title, container, cssStyle] = legacyArgs;
        options = { strength: options, title, container, cssStyle };
    }

    const {
        strength = 1.5,
        title = "Exploded View Analysis",
        container = document.body,
        position = "bottom-center",
        className = "",
        cssVars = {},
        injectCSS = true,
        cssStyle = EXPLODE_SLIDER_CSS
    } = options;

    explodeGroup = group;

    const center = ReturnModelCenter(group);

    for(let i=0;i<group.children.length;i++)
    {
		let part = group.children[i];
        if (!part.isMesh) continue;

        // 只用零件本身的幾何計算中心，不含掛在底下的引線與號碼球
        part.geometry.computeBoundingBox();
        const box = part.geometry.boundingBox.clone().applyMatrix4(part.matrixWorld);
        if (box.isEmpty()) continue;

        const partCenter = group.worldToLocal(box.getCenter(new THREE.Vector3()));
        group.children[i].userData.explodeOrigin = part.position.clone();
		
        group.children[i].userData.explodeOffset = partCenter.sub(center).multiplyScalar(strength);
    }

    //收成Slide面板
    // style 只需要注入一次；放在 <head> 最前面，讓頁面自己的 CSS 永遠可以覆蓋
	if (injectCSS && !document.getElementById("explode-slider-style"))
    {
        const style = document.createElement("style");
        style.id = "explode-slider-style";
        style.textContent = cssStyle;
        document.head.prepend(style);
    }

    if (explodeSliderUI) explodeSliderUI.remove();   // 重複呼叫時移除舊的

    const deck = document.createElement("div");
    deck.className = "explode-deck";
    deck.dataset.position = position;
    if (className) deck.classList.add(...className.split(/\s+/).filter(Boolean));

    // 有指定 container 時改用 container 定位；container 沒有定位的話補上 relative
    if (container !== document.body)
    {
        deck.classList.add("in-container");
        if (getComputedStyle(container).position === "static") container.style.position = "relative";
    }

    // 直接設定 CSS 變數（只作用在這個面板上）
    for (const [name, value] of Object.entries(cssVars))
    {
        deck.style.setProperty(name.startsWith("--") ? name : "--" + name, value);
    }

    deck.innerHTML = `
        <div class="slider-header">
            <span></span>
            <span class="explode-value">0%</span>
        </div>
        <input type="range" min="0" max="1" step="0.01" value="0">`;
    deck.querySelector(".slider-header span").textContent = title;

    const slider = deck.querySelector("input");
    const valueLabel = deck.querySelector(".explode-value");

    slider.addEventListener("input", () => {
        const v = parseFloat(slider.value);
        valueLabel.textContent = Math.round(v * 100) + "%";
        SetExplodeProgress(v);
    });

    container.appendChild(deck);
    explodeSliderUI = deck;

    return slider;
}

function SetExplodeProgress(value)
{
    if (!explodeGroup) return;
    const t = THREE.MathUtils.clamp(value, 0, 1);

    for (const part of explodeGroup.children)
    {
        const { explodeOrigin, explodeOffset } = part.userData;
        if (!explodeOrigin) continue;
        part.position.copy(explodeOrigin).addScaledVector(explodeOffset, t);
    }
}

///Color Picker Popup工具
///搭配 Raycaster：點到模型時開啟調色盤、讀取並修改該零件顏色；按 ✕（或 Esc）關閉並發出 Deselect 取消選取
///
///只改點到的零件：第一次修改顏色時才 clone 該零件的材質（每個零件只 clone 一次），原本的材質記在 WeakMap，可用「重設」還原
///
/// 可用 CSS 變數（括號內為預設值），可寫在頁面 CSS 的 .color-picker-popup 上，或用 options.cssVars 設定：
///   外觀   --panel-bg  --border-color  --cp-blur (15px)  --cp-radius (4px)  --cp-z (20)
///   尺寸   --cp-width (220px)  --cp-padding (14px)  --cp-gap (10px)  --cp-sv-height (140px)
///   文字   --cp-font ('Space Mono', monospace)  --cp-font-size (0.7rem)  --text-dim  --cp-text (rgba(255,255,255,0.9))
///   其他   --cp-thumb-border (2px solid #fff)
const COLOR_PICKER_CSS = `
.color-picker-popup {
    position: absolute;
    width: var(--cp-width, 220px);
    box-sizing: border-box;
    padding: var(--cp-padding, 14px);
    display: flex; flex-direction: column; gap: var(--cp-gap, 10px);
    background: var(--panel-bg, rgba(10, 10, 10, 0.35));
    backdrop-filter: blur(var(--cp-blur, 15px));
    -webkit-backdrop-filter: blur(var(--cp-blur, 15px));
    border: 1px solid var(--border-color, rgba(255, 255, 255, 0.1));
    border-radius: var(--cp-radius, 4px);
    font-family: var(--cp-font, 'Space Mono', monospace);
    font-size: var(--cp-font-size, 0.7rem);
    color: var(--cp-text, rgba(255, 255, 255, 0.9));
    z-index: var(--cp-z, 20);
    user-select: none; -webkit-user-select: none;
    touch-action: none;
}
.color-picker-popup .cp-body {
    display: flex; flex-direction: column; gap: var(--cp-gap, 10px);
}
.color-picker-popup .cp-header {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    color: var(--text-dim, rgba(255, 255, 255, 0.6));
    text-transform: uppercase;
}
.color-picker-popup .cp-title {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.color-picker-popup .cp-close {
    flex: none; width: 20px; height: 20px; padding: 0;
    border: none; border-radius: 50%;
    background: rgba(255, 255, 255, 0.08);
    color: inherit; font-size: 14px; line-height: 20px; text-align: center;
    cursor: pointer;
}
.color-picker-popup .cp-close:hover { background: rgba(255, 255, 255, 0.2); color: #fff; }
.color-picker-popup .cp-sv {
    position: relative; height: var(--cp-sv-height, 140px);
    border-radius: 3px; cursor: crosshair;
    background-image:
        linear-gradient(to top, #000, rgba(0, 0, 0, 0)),
        linear-gradient(to right, #fff, rgba(255, 255, 255, 0));
}
.color-picker-popup .cp-hue {
    position: relative; height: 10px; border-radius: 5px; cursor: pointer;
    background: linear-gradient(to right, #f00 0%, #ff0 16.66%, #0f0 33.33%, #0ff 50%, #00f 66.66%, #f0f 83.33%, #f00 100%);
}
.color-picker-popup .cp-thumb {
    position: absolute; width: 12px; height: 12px;
    border: var(--cp-thumb-border, 2px solid #fff); border-radius: 50%;
    box-shadow: 0 0 2px rgba(0, 0, 0, 0.6);
    transform: translate(-50%, -50%); pointer-events: none;
}
.color-picker-popup .cp-hue .cp-thumb { top: 50%; }
.color-picker-popup .cp-row {
    display: flex; align-items: center; gap: 8px;
}
.color-picker-popup .cp-preview {
    flex: none; width: 28px; height: 22px; border-radius: 3px;
    border: 1px solid rgba(255, 255, 255, 0.2);
}
.color-picker-popup .cp-hex {
    flex: 1; min-width: 0; height: 22px; padding: 0 6px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 3px;
    color: inherit; font: inherit; text-transform: uppercase;
    outline: none; user-select: text; -webkit-user-select: text;
}
.color-picker-popup .cp-hex:focus { border-color: rgba(255, 255, 255, 0.5); }
.color-picker-popup .cp-reset {
    flex: none; height: 22px; padding: 0 8px;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 3px;
    color: inherit; font: inherit; text-transform: uppercase; cursor: pointer;
}
.color-picker-popup .cp-reset:hover { background: rgba(255, 255, 255, 0.2); }
.color-picker-popup .cp-message {
    color: var(--text-dim, rgba(255, 255, 255, 0.6));
}
/* hidden 屬性要放最後，才能蓋過上面的 display: flex */
.color-picker-popup [hidden], .color-picker-popup[hidden] { display: none; }`;

let colorPickerUI = null;          // popup DOM 與各元件參照
let colorPickerTarget = null;      // 目前編輯的 Mesh
const colorPickerHSV = { h: 0, s: 0, v: 1 };

// mesh -> 原本的 material（或 material 陣列）。用 WeakMap：不會被 clone / 匯出，零件刪除時自動回收
const colorPickerOriginalMaterials = new WeakMap();

/**
 * 開啟 / 切換 / 關閉 調色盤
 *
 *   FX.SetupColorPickerPopup(target);          // 開啟並編輯 target 的顏色（已開啟時切換對象）
 *   FX.SetupColorPickerPopup(null);            // 關閉（只關閉，不會發出 Deselect）
 *
 *   FX.SetupColorPickerPopup(target, {
 *       container: threeContainer,             // 放在哪個元素裡（預設：Raycaster 的 canvas 外層元素）
 *       placement: "cursor",                   // cursor（點擊位置旁）/ top-right / top-left / bottom-right / bottom-left
 *       margin: 16,                            // 與點擊位置 / 邊緣的距離（px）
 *       title: "Cube Part",                    // 標題（預設：target.name）
 *       className: "my-picker",                // 額外 class
 *       cssVars: { "--panel-bg": "rgba(10,10,10,0.6)" },
 *       injectCSS: true,                       // false = 不注入預設樣式
 *       cssStyle: COLOR_PICKER_CSS,            // 改用整份自訂樣式
 *       onChange: (mesh, hex) => {}            // 顏色改變時的 callback
 *   });
 *
 * 右上角 ✕ 或按 Esc：關閉並發出 window 'Deselect' 事件（等同點擊空白處，Outline 等選取效果會一起取消）
 */
export function SetupColorPickerPopup(target, options = {})
{
    if (!target)
    {
        CloseColorPickerPopup();
        return;
    }

    const {
        container = lastRaycastElement?.parentElement ?? document.body,
        placement = "cursor",
        margin = 16,
        title = null,
        className = "",
        cssVars = {},
        injectCSS = true,
        cssStyle = COLOR_PICKER_CSS,
        onChange = null
    } = options;

    // style 只注入一次，放在 <head> 最前面，頁面 CSS 可直接覆蓋
    if (injectCSS && !document.getElementById("color-picker-style"))
    {
        const style = document.createElement("style");
        style.id = "color-picker-style";
        style.textContent = cssStyle;
        document.head.prepend(style);
    }

    // 每次開啟都重建 popup（options 可能不同），舊的先移除
    RemoveColorPickerDOM();

    const mesh = FindColorPickerMesh(target);
    colorPickerTarget = mesh;

    const ui = BuildColorPickerDOM(title ?? target.name ?? "");
    ui.onChange = onChange;
    colorPickerUI = ui;

    if (className) ui.root.classList.add(...className.split(/\s+/).filter(Boolean));
    for (const [name, value] of Object.entries(cssVars))
    {
        ui.root.style.setProperty(name.startsWith("--") ? name : "--" + name, value);
    }

    if (container !== document.body && getComputedStyle(container).position === "static") container.style.position = "relative";
    container.appendChild(ui.root);

    // 讀取目前顏色
    const color = mesh ? GetMeshColor(mesh) : null;

    if (!color)
    {
        // 沒有可調整的顏色：只顯示提示與關閉按鈕
        ui.body.hidden = true;
        ui.message.hidden = false;
    }
    else
    {
        // getHexString() 會轉成 sRGB，與 CSS / 畫面上的 HEX 相同色彩空間
        Object.assign(colorPickerHSV, HexToHSV("#" + color.getHexString()));
        UpdateColorPickerUI();
        UpdateColorPickerResetButton();
    }

    PlaceColorPickerPopup(ui.root, container, placement, margin);

    document.addEventListener("keydown", OnColorPickerKeyDown);
}

///關閉調色盤（不發出 Deselect）
export function CloseColorPickerPopup()
{
    RemoveColorPickerDOM();
    colorPickerTarget = null;
}

///把零件恢復成原本的材質，並釋放 clone 出來的材質
export function ResetColorPickerMaterial(mesh = colorPickerTarget)
{
    if (!mesh || !colorPickerOriginalMaterials.has(mesh)) return;

    const cloned = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mesh.material = colorPickerOriginalMaterials.get(mesh);
    colorPickerOriginalMaterials.delete(mesh);
    cloned.forEach(m => m.dispose());

    // 調色盤正在編輯這個零件時，同步更新畫面
    if (mesh === colorPickerTarget && colorPickerUI)
    {
        const color = GetMeshColor(mesh);
        if (!color) return;
        const hex = "#" + color.getHexString();
        Object.assign(colorPickerHSV, HexToHSV(hex));
        UpdateColorPickerUI();
        UpdateColorPickerResetButton();
        colorPickerUI.onChange?.(mesh, hex);
    }
}

function RemoveColorPickerDOM()
{
    document.removeEventListener("keydown", OnColorPickerKeyDown);
    if (colorPickerUI) colorPickerUI.root.remove();
    colorPickerUI = null;
}

function OnColorPickerKeyDown(event)
{
    // 正在輸入 HEX 時，Esc 只離開輸入框
    if (event.key !== "Escape") return;
    if (document.activeElement === colorPickerUI?.hexInput) { colorPickerUI.hexInput.blur(); return; }
    CloseColorPickerAndDeselect();
}

///✕ / Esc：關閉並取消選取
function CloseColorPickerAndDeselect()
{
    CloseColorPickerPopup();
    window.dispatchEvent(new CustomEvent('Deselect'));
}

///Raycast 點到的一定是 Mesh；若傳入的是 Group，就找第一個有材質的 Mesh
///不往下 traverse Mesh 的子物件，避免改到掛在零件底下的引線、號碼球
function FindColorPickerMesh(target)
{
    if (target.isMesh) return target;

    let found = null;
    target.traverse(o => { if (!found && o.isMesh && o.material) found = o; });
    return found;
}

function GetMeshMaterials(mesh)
{
    return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

function GetMeshColor(mesh)
{
    const mat = GetMeshMaterials(mesh).find(m => m && m.color && m.color.isColor);
    return mat ? mat.color : null;
}

///第一次修改時才 clone 材質（每個零件只 clone 一次），之後都修改同一顆
function GetEditableMaterials(mesh)
{
    if (!colorPickerOriginalMaterials.has(mesh))
    {
        colorPickerOriginalMaterials.set(mesh, mesh.material);
        mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map(m => m.clone())
            : mesh.material.clone();
    }
    return GetMeshMaterials(mesh);
}

function ApplyColorPickerColor(hex)
{
    const mesh = colorPickerTarget;
    if (!mesh) return;

    for (const mat of GetEditableMaterials(mesh))
    {
        if (mat && mat.color && mat.color.isColor) mat.color.set(hex);   // hex 字串視為 sRGB，Three.js 會自動轉換
    }

    UpdateColorPickerResetButton();
    colorPickerUI?.onChange?.(mesh, hex);
}

function BuildColorPickerDOM(title)
{
    const root = document.createElement("div");
    root.className = "color-picker-popup";
    root.innerHTML = `
        <div class="cp-header">
            <span class="cp-title"></span>
            <button type="button" class="cp-close" title="關閉並取消選取" aria-label="Close">×</button>
        </div>
        <div class="cp-message" hidden>此物件沒有可調整的顏色</div>
        <div class="cp-body">
            <div class="cp-sv"><div class="cp-thumb"></div></div>
            <div class="cp-hue"><div class="cp-thumb"></div></div>
            <div class="cp-row">
                <div class="cp-preview"></div>
                <input class="cp-hex" type="text" maxlength="7" spellcheck="false">
                <button type="button" class="cp-reset" title="恢復成原本的材質">Reset</button>
            </div>
        </div>`;

    const ui = {
        root,
        body:           root.querySelector(".cp-body"),
        message:        root.querySelector(".cp-message"),
        sv:             root.querySelector(".cp-sv"),
        svThumb:        root.querySelector(".cp-sv .cp-thumb"),
        hue:            root.querySelector(".cp-hue"),
        hueThumb:       root.querySelector(".cp-hue .cp-thumb"),
        preview:        root.querySelector(".cp-preview"),
        hexInput:       root.querySelector(".cp-hex"),
        resetButton:    root.querySelector(".cp-reset"),
        onChange: null
    };

    root.querySelector(".cp-title").textContent = title;
    root.querySelector(".cp-close").addEventListener("click", CloseColorPickerAndDeselect);

    // 飽和度 / 明度方塊
    DragOnElement(ui.sv, (x, y) => {
        colorPickerHSV.s = x;
        colorPickerHSV.v = 1 - y;
        CommitColorPickerHSV();
    });

    // 色相條
    DragOnElement(ui.hue, (x) => {
        colorPickerHSV.h = Math.min(x, 0.9999) * 360;
        CommitColorPickerHSV();
    });

    // HEX 輸入：Enter 或離開輸入框時套用，格式不對就還原
    const commitHex = () => {
        const hex = NormalizeHex(ui.hexInput.value);
        if (hex)
        {
            Object.assign(colorPickerHSV, HexToHSV(hex));
            ApplyColorPickerColor(hex);
        }
        UpdateColorPickerUI();
    };
    ui.hexInput.addEventListener("keydown", e => { if (e.key === "Enter") ui.hexInput.blur(); });
    ui.hexInput.addEventListener("change", commitHex);

    // 重設：恢復原本的材質
    ui.resetButton.addEventListener("click", () => ResetColorPickerMaterial());

    // popup 上的操作不要影響到後面的 canvas（OrbitControls 的滾輪縮放等）
    root.addEventListener("wheel", e => e.stopPropagation());

    return ui;
}

function CommitColorPickerHSV()
{
    ApplyColorPickerColor(HSVToHex(colorPickerHSV));
    UpdateColorPickerUI();
}

///依 HSV 更新所有 UI（方塊底色、兩個圓點、預覽、HEX 文字）
function UpdateColorPickerUI()
{
    const ui = colorPickerUI;
    if (!ui) return;

    const { h, s, v } = colorPickerHSV;
    const hex = HSVToHex(colorPickerHSV);

    ui.sv.style.backgroundColor = `hsl(${h}, 100%, 50%)`;
    ui.svThumb.style.left = (s * 100) + "%";
    ui.svThumb.style.top = ((1 - v) * 100) + "%";
    ui.svThumb.style.background = hex;
    ui.hueThumb.style.left = (h / 360 * 100) + "%";
    ui.hueThumb.style.background = `hsl(${h}, 100%, 50%)`;
    ui.preview.style.background = hex;

    // 使用者正在輸入時不覆蓋輸入框
    if (document.activeElement !== ui.hexInput) ui.hexInput.value = hex.toUpperCase();
}

///還沒修改過（沒有 clone 材質）時，Reset 按鈕停用
function UpdateColorPickerResetButton()
{
    if (!colorPickerUI) return;
    colorPickerUI.resetButton.disabled = !(colorPickerTarget && colorPickerOriginalMaterials.has(colorPickerTarget));
    colorPickerUI.resetButton.style.opacity = colorPickerUI.resetButton.disabled ? 0.35 : 1;
}

///在元素上按住拖曳，回傳 0~1 的相對座標；用 pointer capture，拖出元素外也能繼續
function DragOnElement(element, callback)
{
    const update = (event) => {
        const rect = element.getBoundingClientRect();
        const x = THREE.MathUtils.clamp((event.clientX - rect.left) / rect.width, 0, 1);
        const y = THREE.MathUtils.clamp((event.clientY - rect.top) / rect.height, 0, 1);
        callback(x, y);
    };

    element.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        element.setPointerCapture(event.pointerId);
        update(event);
    });
    element.addEventListener("pointermove", (event) => {
        if (element.hasPointerCapture(event.pointerId)) update(event);
    });
}

///決定 popup 位置（相對於 container），並限制在 container 範圍內
function PlaceColorPickerPopup(popup, container, placement, margin)
{
    const rect = container === document.body
        ? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
        : container.getBoundingClientRect();

    if (container === document.body) popup.style.position = "fixed";

    const w = popup.offsetWidth;
    const h = popup.offsetHeight;
    let x, y;

    if (placement === "cursor" && lastRaycastPointer)
    {
        // 預設放在點擊位置的右下方；右邊放不下就放左邊，下面放不下就往上
        const px = lastRaycastPointer.clientX - rect.left;
        const py = lastRaycastPointer.clientY - rect.top;
        x = (px + margin + w <= rect.width) ? px + margin : px - margin - w;
        y = (py + margin + h <= rect.height) ? py + margin : py - margin - h;
    }
    else
    {
        const p = placement === "cursor" ? "top-right" : placement;
        x = p.includes("left") ? margin : rect.width - w - margin;
        y = p.includes("bottom") ? rect.height - h - margin : margin;
    }

    // 不超出 container
    x = THREE.MathUtils.clamp(x, 8, Math.max(8, rect.width - w - 8));
    y = THREE.MathUtils.clamp(y, 8, Math.max(8, rect.height - h - 8));

    popup.style.left = x + "px";
    popup.style.top = y + "px";
}

///色彩轉換（全部在 sRGB 0~1 空間計算，與畫面上看到的顏色一致）
function NormalizeHex(value)
{
    if (typeof value !== "string") return null;
    let hex = value.trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(hex)) hex = hex.split("").map(c => c + c).join("");
    return /^[0-9a-f]{6}$/i.test(hex) ? "#" + hex.toLowerCase() : null;
}

function HexToHSV(hex)
{
    const n = parseInt(hex.slice(1), 16);
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;

    let h = 0;
    if (d !== 0)
    {
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60;
        if (h < 0) h += 360;
    }
    // 灰階時保留原本的色相，避免拖到灰色後色相條跳回紅色
    else h = colorPickerHSV.h;

    return { h, s: max === 0 ? 0 : d / max, v: max };
}

function HSVToHex({ h, s, v })
{
    const f = (n) => {
        const k = (n + h / 60) % 6;
        return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    };
    const toHex = (x) => Math.round(x * 255).toString(16).padStart(2, "0");
    return "#" + toHex(f(5)) + toHex(f(3)) + toHex(f(1));
}

/**
 * 檢查指定的物件（或其任何一層父節點）是否包含特定名稱
 * @param {THREE.Object3D} node - 當前的 Three.js 物件/Mesh
 * @param {string|Array<string>} targetName - 要忽略的父節點名稱或名稱陣列
 * @returns {boolean} - 若屬於該父節點層級，回傳 true
 */
export function ShouldIgnoreHierarchy(node, targetName) 
{
  if (!node) return false;

  const targets = Array.isArray(targetName) ? targetName : [targetName];
  let parent = node;

  while (parent) {
    if (parent.name && targets.includes(parent.name)) {
      return true; // 找到了匹配的父節點，需要忽略
    }
    parent = parent.parent; // 向上爬升一層層級
  }

  return false; // 代表不屬於該層級
}

///尺寸標註工具
// target：量測目標；offset：標註線離物件邊緣的距離；scale：比例尺；unit：單位
// 回傳標註用的 Group，要移除時呼叫 RemoveDimensionLabels(回傳值)
export const dimLineMaterial = new THREE.LineBasicMaterial({ color: 0x000000 });

export function InstDimensionLabels(target, offset = 1, scale = 1, unit = "mm")
{
    RecomputeBounds(target);   // 以實際頂點計算外框，不採用模型檔內的數值
    target.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(target);
    if (box.isEmpty()) return null;

    const { min, max } = box;
    const size = box.getSize(new THREE.Vector3());
    const arrow = Math.max(size.x, size.y, size.z) * 0.03;   // 箭頭大小：物件最大邊的 3%
    const V = (x, y, z) => new THREE.Vector3(x, y, z);

    const group = new THREE.Group();
    group.name = "DimensionEffect";

    // 長（X）：前方下緣，往前（+Z）偏移
    AddDimension(group, V(min.x, min.y, max.z), V(max.x, min.y, max.z), V(0, 0, 1),
                 offset, arrow, FormatDimension(size.x, scale, unit));

    // 寬（Z）：右側下緣，往右（+X）偏移
    AddDimension(group, V(max.x, min.y, min.z), V(max.x, min.y, max.z), V(1, 0, 0),
                 offset, arrow, FormatDimension(size.z, scale, unit));

    // 高（Y）：左前方垂直邊，往左（-X）偏移
    AddDimension(group, V(min.x, min.y, max.z), V(min.x, max.y, max.z), V(-1, 0, 0),
                 offset, arrow, FormatDimension(size.y, scale, unit));

    // 加到場景最上層（標註用世界座標計算）
    let root = target;
    while (root.parent) root = root.parent;
    root.add(group);

    return group;
}

// 依實際頂點重新計算每個 mesh 的 boundingBox 與 boundingSphere
function RecomputeBounds(target)
{
    target.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        o.geometry.computeBoundingBox();
        o.geometry.computeBoundingSphere();
    });
}

// a、b：被量測邊的兩端；normal：偏移方向（單位向量）
function AddDimension(group, a, b, normal, offset, arrow, text)
{
    const p1 = a.clone().addScaledVector(normal, offset);
    const p2 = b.clone().addScaledVector(normal, offset);
    const axis = p2.clone().sub(p1).normalize();
    const over = normal.clone().multiplyScalar(arrow * 0.5);   // 延伸線稍微超出標註線

    const points = [
        // 延伸線
        a, p1.clone().add(over),
        b, p2.clone().add(over),
        // 標註線
        p1, p2,
        // 兩端箭頭
        p1, p1.clone().addScaledVector(axis,  arrow).addScaledVector(normal,  arrow * 0.3),
        p1, p1.clone().addScaledVector(axis,  arrow).addScaledVector(normal, -arrow * 0.3),
        p2, p2.clone().addScaledVector(axis, -arrow).addScaledVector(normal,  arrow * 0.3),
        p2, p2.clone().addScaledVector(axis, -arrow).addScaledVector(normal, -arrow * 0.3),
    ];

    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), dimLineMaterial);
    lines.raycast = () => {};   // 不參與點選
    group.add(lines);

    // 數值標籤，放在標註線中點
    const div = document.createElement("div");
    div.className = "dim-label";
    div.textContent = text;
    div.style.cssText = `
        padding: 2px 6px; border-radius: 3px;
        background: rgba(0, 0, 0, 0.6); color: #fff;
        font: 13px 'Rajdhani', sans-serif; white-space: nowrap;`;

    const label = new CSS2DObject(div);
    label.position.copy(p1).add(p2).multiplyScalar(0.5);
    group.add(label);
}

// 量測值 × 比例尺，最多保留兩位小數並去掉多餘的 0
function FormatDimension(value, scale, unit)
{
    return `${parseFloat((value * scale).toFixed(2))} ${unit}`;
}

export function RemoveDimensionLabels(group)
{
    if (!group) return;
    group.traverse((o) => {
        if (o.isCSS2DObject) o.element.remove();
        if (o.geometry) o.geometry.dispose();
    });
    group.removeFromParent();
}

/**
const dim = InstDimensionLabels(main_model, 0.06, 1000, "mm");
RemoveDimensionLabels(dim);          // ✅ 正確
RemoveDimensionLabels(main_model);   // ❌ 會把模型的幾何也釋放掉，模型會壞掉
dim = null;                          //移除後建議把變數設成 null，避免之後誤用到已經移除的 group：
**/


///Section View Effect工具

let sectionPlane = null;           // 剖面平面（THREE.Plane），由 SetupSectionPanel 建立
let sectionCap = null;             // 剖面蓋（只畫在 stencil 標記的位置）
let sectionHelper = null;          // 剖面平面外框（Show Plane）

const sectionStencils = [];        // 每個模型一組 stencil
const sectionClipGroups = [];      // 每個模型一組裁切群組
const sectionBounds = new THREE.Box3();   // 所有剖面模型合起來的範圍（世界座標

///剖面（Section View）只使用一個平面
///屬性名稱就是面板上顯示的名稱，命名比照 SolidWorks Section View
const section_params = {

	section: {
		'Enabled': false,       // 啟用剖視圖
		'Plane': 'Right',       // 剖面基準面：Front / Top / Right
		'Offset': 0,            // 剖面偏移距離（沿平面法線）
		'Flip Side': false,     // 反轉剖面方向（切換保留哪一側）
		'Show Plane': false     // 顯示剖面平面外框

	}

};

///各基準面的平面法線（Flip Side 前）
///模型方向依 glTF 慣例：前 +Z、上 +Y、右 +X
const SECTION_NORMALS = {
	Right: new THREE.Vector3( - 1, 0, 0 ),  // 右基準面（YZ 平面），沿 X 切
	Top:   new THREE.Vector3( 0, - 1, 0 ),  // 上基準面（XZ 平面），沿 Y 切
	Front: new THREE.Vector3( 0, 0, - 1 ),  // 前基準面（XY 平面），沿 Z 切
};

///切換剖面基準面：法線改成該方向（保留 Flip Side 與目前的 Offset）
function SetSectionPlane( name )
{
	const normal = SECTION_NORMALS[ name ].clone();
	if ( section_params.section[ 'Flip Side' ] ) normal.negate();

	sectionPlane.normal.copy( normal );
	sectionPlane.constant = section_params.section[ 'Offset' ];
}

///stencil：用模型 geometry 標記「切口內部」的像素，剖面蓋只畫在這些位置
///正反面都畫、只寫 stencil 不寫顏色與深度，每經過一層表面就翻轉一次
function CreateSectionStencil( geometry )
{
	const group = new THREE.ClippingGroup();
	group.clippingPlanes = [ sectionPlane ];

	const material = new THREE.MeshBasicNodeMaterial();
	material.side = THREE.DoubleSide;
	material.depthWrite = false;
	material.depthTest = false;
	material.colorWrite = false;
	material.stencilWrite = true;
	material.stencilFunc = THREE.AlwaysStencilFunc;
	material.stencilFail = THREE.InvertStencilOp;
	material.stencilZFail = THREE.InvertStencilOp;
	material.stencilZPass = THREE.InvertStencilOp;

	const mesh = new THREE.Mesh( geometry, material );
	mesh.renderOrder = 1;
	mesh.raycast = () => {};   // 只用來寫 stencil，不參與點選
	group.add( mesh );

	return group;
}

///剖面蓋：只在 stencil 不為 0 的地方繪製，畫完把 stencil 清回 0
function CreateSectionCap(sectionCapColor= 0xE91E63)
{
	const material = new THREE.MeshStandardNodeMaterial( {

		color: sectionCapColor,
		metalness: 0.1,
		roughness: 0.75,

		stencilWrite: true,
		stencilRef: 0,
		stencilFunc: THREE.NotEqualStencilFunc,
		stencilFail: THREE.ReplaceStencilOp,
		stencilZFail: THREE.ReplaceStencilOp,
		stencilZPass: THREE.ReplaceStencilOp,

	} );

	// 1×1 的平面，實際大小在 SetupClippingModel 依模型尺寸用 scale 調整
	const cap = new THREE.Mesh( new THREE.PlaneGeometry( 1, 1 ), material );
	cap.renderOrder = 1.1;   // 在 stencil 之後、模型之前
	cap.raycast = () => {};
	return cap;
}

///建立剖面效果：stencil + 被剖面平面裁切的模型，全部放進 main_model
///必須在模型載入完成、拿到合併後的 geometry 之後呼叫
export function SetupClippingModel(geometry, modelMaterial, thisParent)
{
	if ( ! sectionPlane )
	{
		console.warn( 'SetupClippingModel：請先呼叫 SetupSectionPanel 建立剖面平面' );
		return null;
	}

	const stencil = CreateSectionStencil( geometry );
	thisParent.add( stencil );
	sectionStencils.push( stencil );

	const clipGroup = new THREE.ClippingGroup();
	clipGroup.clippingPlanes = [ sectionPlane ];
	clipGroup.clipShadows = true;
	thisParent.add( clipGroup );
	sectionClipGroups.push( clipGroup );

	const clippedModel = new THREE.Mesh( geometry, modelMaterial );
	clippedModel.castShadow = true;
	clippedModel.renderOrder = 6;
	clipGroup.add( clippedModel );

	// 剖面蓋、平面外框依「所有」模型合起來的大小縮放
	// 只用這次的 geometry 會變成只看最後一個模型，前面的模型切口可能比蓋子大
	if ( ! geometry.boundingBox ) geometry.computeBoundingBox();
	thisParent.updateWorldMatrix( true, false );
	sectionBounds.union( geometry.boundingBox.clone().applyMatrix4( thisParent.matrixWorld ) );
	FitSectionSizeToBox( sectionBounds );

	// 模型通常比面板晚建立，再套用一次面板目前的 Enabled 狀態（包含這次新加的模型）
	SectionViewEffect( section_params.section[ 'Enabled' ] );

	return clippedModel;
}

///依所有剖面模型合起來的範圍（世界座標 Box3）決定剖面蓋與平面外框的大小
///剖面蓋放在「平面上離原點最近的點」，所以要涵蓋 中心偏移 + 半徑
function FitSectionSizeToBox( box )
{
	if ( box.isEmpty() ) return;
	const sphere = box.getBoundingSphere( new THREE.Sphere() );

	const size = ( sphere.center.length() + sphere.radius ) * 2.2;

	if ( sectionCap ) sectionCap.scale.set( size, size, 1 );
	if ( sectionHelper ) sectionHelper.size = size;
}

///剖面平面，預設為右基準面
export function SetupSectionPanel(thisScene,sectionCapColor= 0xE91E63)
{
	sectionPlane = new THREE.Plane( SECTION_NORMALS[ section_params.section[ 'Plane' ] ].clone(), section_params.section[ 'Offset' ] );

	sectionHelper = new THREE.PlaneHelper( sectionPlane, 2, 0x000000 );
	sectionHelper.visible = section_params.section[ 'Show Plane' ];
	thisScene.add( sectionHelper );

	sectionCap = CreateSectionCap(sectionCapColor);
	thisScene.add( sectionCap );

    // 套用面板的初始狀態
    SectionViewEffect( section_params.section[ 'Enabled' ] );
}

///啟用 / 關閉剖視圖：裁切、stencil、剖面蓋、平面外框一起切換
export function SectionViewEffect( on )
{
	for ( const g of sectionClipGroups ) g.enabled = on;
	for ( const s of sectionStencils ) s.visible = on;
	if ( sectionCap ) sectionCap.visible = on;
	if ( sectionHelper ) sectionHelper.visible = on && section_params.section[ 'Show Plane' ];
}

export function UpdateSectionViewEffect()
{
    if(!sectionPlane||!sectionCap) return;

    ///剖面蓋跟著剖面平面移動、轉向（正面朝向保留的那一側）
	///關閉剖視圖時也持續更新，重新開啟時剖面蓋才會在正確位置
	sectionPlane.coplanarPoint( sectionCap.position );
	sectionCap.lookAt( sectionCap.position.clone().sub( sectionPlane.normal ) );
}

///生成剖面視圖控制面板
export function InstSectionViewControlPanel({thisCSS=null,range=1}={})
{
    const gui = new GUI( { title: 'Section View', width: 220 } );

    if(thisCSS)gui.domElement.classList.add( thisCSS );

	gui.add( section_params.section, 'Enabled' ).onChange( SectionViewEffect );

	gui.add( section_params.section, 'Plane', [ 'Front', 'Top', 'Right' ] ).onChange( SetSectionPlane );

	// listen()：按 Flip Side 後 Offset 的數值會變號，滑桿自動同步顯示
	gui.add( section_params.section, 'Offset', - 1*range, 1*range, 0.001 ).listen().onChange( d => sectionPlane.constant = d );

	gui.add( section_params.section, 'Flip Side' ).onChange( () => {

		sectionPlane.negate();
		section_params.section[ 'Offset' ] = sectionPlane.constant;

	} );

	gui.add( section_params.section, 'Show Plane' ).onChange( v => sectionHelper.visible = v && section_params.section[ 'Enabled' ] );
}

///量測工具
// 可同時保留多組量測：點第一點 → 移動滑鼠預覽 → 點第二點完成一組，再點擊會開始下一組
// Esc：取消還沒完成的那一組；沒有進行中的量測時，離開量測模式
// Backspace / Delete：刪除最後一組量測
// 離開量測模式時清除所有量測
// 點到模型時落在模型表面上（實心端點）；剖視圖開啟時，被切掉（看不見）的部分不會被點到
// 點在空白處（例如貫穿孔）時，落在「面向相機的平面」上（空心端點）：
//   第一點 → 平面通過旋轉中心；第二點 → 平面通過第一點，量到的是畫面上的平面距離
//   正投影的上 / 前 / 右視圖下，等同在工程圖上量兩點的距離
// 按住 Alt 點擊：忽略模型，一律落在平面上（斜看貫穿孔時點到內壁、或孔後面有其他零件擋住時使用）
// 平面量測：放第一點時，若相機正對某個軸（上 / 下 / 前 / 右視圖，或自己轉到正對），
//   第二點會投影到「通過第一點、垂直於該軸」的平面上，只量平面距離，標籤加上 XZ / XY / YZ
//   每組量測在放第一點時就決定是否投影，之後切換視角也不會改變
// 以下三個值由 SetupMeasureTool 的 options 設定
let MEASURE_UNIT_SCALE = 1;         // 模型的 1 單位 × scale = 顯示的數值（例：glb 是公尺、要顯示 mm → 1000）
let MEASURE_UNIT = "mm";            // 標籤上顯示的單位文字
let MEASURE_DECIMALS = 1;           // 小數位數
const MEASURE_COLOR = 0xff5722;     // 量測線顏色（與 .measure-point 的邊框同色）
const CLICK_MOVE_TOLERANCE = 5;     // 按下到放開移動超過這個像素，視為旋轉視角，不放點
const MEASURE_LOCK_ANGLE = 1;       // 相機方向和軸的夾角在這個角度（度）以內，視為正對該軸，啟用平面量測

// 正對各軸時的投影平面：normal = 平面法線（也就是被忽略的方向），tag = 標籤上的平面名稱
const MEASURE_LOCKS = [
	{ normal: new THREE.Vector3( 0, 1, 0 ), tag: "XZ" },   // 上視圖、下視圖：水平距離
	{ normal: new THREE.Vector3( 0, 0, 1 ), tag: "XY" },   // 前視圖
	{ normal: new THREE.Vector3( 1, 0, 0 ), tag: "YZ" },   // 右視圖
];

const measure = {
	active: false,
	group: null,      // 所有量測物件的父層
	items: [],        // 已完成的量測
	current: null,    // 進行中的量測（只放了第一點）
};

// 量測線共用的材質：關閉深度測試，永遠畫在模型前面
const measureLineMaterial = new THREE.LineBasicNodeMaterial( { color: MEASURE_COLOR, depthTest: false, depthWrite: false } );
const measureRaycaster = new THREE.Raycaster();
const measurePointer = new THREE.Vector2();
let measureTarget=null;
let measureCamera=null;
let measureRenderer=null;
let measureControls=null;
let measureDownPos = null;
let measurePreviewEvent = null;
let measurePreviewPending = false;

/**
 * 建立距離量測工具
 *
 *   FX.SetupMeasureTool(main_model, scene, camera, renderer, controls, { scale: 1, unit: "mm" });
 *
 * options：
 *   scale    模型的 1 單位要乘多少，才是顯示的數值（預設 1）
 *            確認方法：量一個已知尺寸的物件（例如 100 mm 的校正方塊），量到 100 → 1；量到 0.1 → 1000
 *   unit     標籤上顯示的單位文字（預設 "mm"），只是文字，不會自動換算
 *   decimals 小數位數（預設 1）
 *
 * 舊寫法（第 6 個參數傳 "mm" / "cm" / "m"）仍可使用，會假設 glb 的單位是公尺來換算
 */
export function SetupMeasureTool(target,thisScene,thisCamera,thisRenderer,thisControls,options = {})
{
    measureTarget=target;
    measureRenderer=thisRenderer;
    measureCamera=thisCamera;
    measureControls=thisControls;

    // 相容舊寫法：傳入單位字串時，假設 glb 是公尺
    if ( typeof options === "string" )
    {
        const legacyScale = { mm: 1000, cm: 100, m: 1 };
        options = { scale: legacyScale[ options ] ?? 1000, unit: options in legacyScale ? options : "mm" };
    }

    const { scale = 1, unit = "mm", decimals = 1 } = options ?? {};
    MEASURE_UNIT_SCALE = scale;
    MEASURE_UNIT = unit;
    MEASURE_DECIMALS = decimals;

	measure.group = new THREE.Group();
	measure.group.name = "MeasureTool";
	thisScene.add( measure.group );   // 不放進 main_model，避免影響外框計算

	const dom = measureRenderer.domElement;

	dom.addEventListener( "pointerdown", ( e ) => {
		if ( ! measure.active || e.button !== 0 ) return;
		measureDownPos = { x: e.clientX, y: e.clientY };
	} );

	// 放開時移動很少才算點擊（拖曳是旋轉視角）
	dom.addEventListener( "pointerup", ( e ) => {
		if ( ! measure.active || ! measureDownPos || e.button !== 0 ) return;
		const moved = Math.hypot( e.clientX - measureDownPos.x, e.clientY - measureDownPos.y );
		measureDownPos = null;
		if ( moved > CLICK_MOVE_TOLERANCE ) return;

		const pick = PickMeasurePoint( e );
		if ( pick ) AddMeasurePoint( pick.point, pick.onSurface );
	} );

	// 放下第一點後，滑鼠移動時預覽（每幀最多算一次，避免模型很大時卡頓；觸控沒有 hover，不預覽）
	dom.addEventListener( "pointermove", ( e ) => {
		if ( ! measure.active || ! measure.current || e.pointerType !== "mouse" ) return;
		measurePreviewEvent = e;
		if ( measurePreviewPending ) return;
		measurePreviewPending = true;
		requestAnimationFrame( () => {
			measurePreviewPending = false;
			if ( ! measure.current ) return;
			const pick = PickMeasurePoint( measurePreviewEvent );
			if ( pick ) UpdateMeasureItem( measure.current, measure.current.a, pick.point, pick.onSurface );
		} );
	} );

	window.addEventListener( "keydown", ( e ) => {
		if ( ! measure.active ) return;
		// 正在面板的輸入框打字時（例如 Offset 數值）不處理，避免 Backspace 被攔截
		const t = e.target;
		if ( t && ( t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test( t.tagName ) ) ) return;

		if ( e.key === "Escape" )
		{
			if ( measure.current ) { RemoveMeasureItem( measure.current ); measure.current = null; }
			else SetMeasureMode( false );
		}
		else if ( e.key === "Backspace" || e.key === "Delete" )
		{
			e.preventDefault();
			if ( measure.current ) { RemoveMeasureItem( measure.current ); measure.current = null; }
			else if ( measure.items.length ) RemoveMeasureItem( measure.items.pop() );
		}
	} );
}

// 從滑鼠位置取得模型表面上的點；沒點到模型時回傳 null
function PickSurfacePoint( e )
{
	const rect = measureRenderer.domElement.getBoundingClientRect();
	measurePointer.set(
		( ( e.clientX - rect.left ) / rect.width ) * 2 - 1,
		- ( ( e.clientY - rect.top ) / rect.height ) * 2 + 1 );
	measureRaycaster.setFromCamera( measurePointer, measureCamera );

	// 按住 Alt：不找模型表面，交給 PickMeasurePoint 改用平面取點
	if ( e.altKey ) return null;

	// 只點看得見的 Mesh：traverseVisible 會連同隱藏物件底下的子物件一起跳過
	// （Raycaster 本身不會略過 visible = false 的物件）
	const targets = [];
	measureTarget.traverseVisible( ( o ) => { if ( o.isMesh ) targets.push( o ); } );

	for ( const hit of measureRaycaster.intersectObjects( targets, false ) )
	{
		if ( IsHitClippedBySection( hit ) ) continue;   // 被剖面切掉（看不見）的交點跳過
		return hit.point.clone();
	}
	return null;
}

// 剖視圖開啟時，裁切群組裡的模型在剖面負側的部分看不見，raycast 不會自動考慮裁切，所以自行判斷
function IsHitClippedBySection( hit )
{
	if ( ! sectionPlane || ! section_params.section[ 'Enabled' ] ) return false;

	// 只有放在裁切群組底下的模型會被剖面切掉
	let inClipGroup = false;
	hit.object.traverseAncestors( ( a ) => { if ( sectionClipGroups.includes( a ) ) inClipGroup = true; } );

	return inClipGroup && sectionPlane.distanceToPoint( hit.point ) < 0;
}

// 量測用的取點：先找模型表面，沒點到模型時改用面向相機的平面，所以點在任何位置都能放點
const measurePlane = new THREE.Plane();
const measureViewDir = new THREE.Vector3();

function PickMeasurePoint( e )
{
	const surface = PickSurfacePoint( e );   // 會順便設定 measureRaycaster 的射線
	if ( surface ) return { point: surface, onSurface: true };

	// 第二點用第一點的深度，第一點用旋轉中心的深度
	const anchor = measure.current ? measure.current.a : measureControls.target;
	measureCamera.getWorldDirection( measureViewDir );
	measurePlane.setFromNormalAndCoplanarPoint( measureViewDir, anchor );

	const point = measureRaycaster.ray.intersectPlane( measurePlane, new THREE.Vector3() );
	return point ? { point, onSurface: false } : null;
}

// 相機正對某個軸時回傳對應的投影平面設定，否則回傳 null（一般 3D 量測）
function GetMeasureLock()
{
	measureCamera.getWorldDirection( measureViewDir );
	const minDot = Math.cos( THREE.MathUtils.degToRad( MEASURE_LOCK_ANGLE ) );
	return MEASURE_LOCKS.find( ( lock ) => Math.abs( measureViewDir.dot( lock.normal ) ) >= minDot ) || null;
}

// 建立一組量測的顯示物件：量測線、兩個端點、距離標籤
function CreateMeasureItem( a, onSurface = true )
{
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( "position", new THREE.Float32BufferAttribute( new Float32Array( 6 ), 3 ) );
	const line = new THREE.Line( geometry, measureLineMaterial );
	line.renderOrder = 999;
	line.frustumCulled = false;
	line.raycast = () => {};
	line.visible = false;

	const markers = [ 0, 1 ].map( () => {
		const el = document.createElement( "div" );
		el.className = "measure-point";
		const marker = new CSS2DObject( el );
		marker.visible = false;
		return marker;
	} );

	const labelEl = document.createElement( "div" );
	labelEl.className = "measure-label";
	const label = new CSS2DObject( labelEl );
	label.visible = false;

	const group = new THREE.Group();
	group.add( line, markers[ 0 ], markers[ 1 ], label );
	measure.group.add( group );

	markers[ 0 ].position.copy( a );
	markers[ 0 ].element.classList.toggle( "free", ! onSurface );
	markers[ 0 ].visible = true;

	return { group, line, markers, label, a, lock: GetMeasureLock() };
}

function UpdateMeasureItem( item, a, b, bOnSurface = true )
{
	// 平面量測：第二點沿平面法線投影到第一點所在的平面（正投影下畫面位置不變）
	if ( item.lock )
	{
		const n = item.lock.normal;
		b = b.clone().addScaledVector( n, - n.dot( b.clone().sub( a ) ) );
	}

	item.markers[ 0 ].position.copy( a );
	item.markers[ 1 ].position.copy( b );
	item.markers[ 1 ].element.classList.toggle( "free", ! bOnSurface );
	item.markers[ 1 ].visible = true;

	const pos = item.line.geometry.getAttribute( "position" );
	pos.setXYZ( 0, a.x, a.y, a.z );
	pos.setXYZ( 1, b.x, b.y, b.z );
	pos.needsUpdate = true;
	item.line.visible = true;

	const distance = a.distanceTo( b ) * MEASURE_UNIT_SCALE;
	item.label.element.textContent = distance.toFixed( MEASURE_DECIMALS ) + " " + MEASURE_UNIT;
	if ( item.lock )
	{
		const tag = document.createElement( "span" );
		tag.className = "measure-tag";
		tag.textContent = item.lock.tag;
		item.label.element.appendChild( tag );
	}
	item.label.position.copy( a ).add( b ).multiplyScalar( 0.5 );
	item.label.visible = true;
}

// 移除一組量測
// CSS2DObject 只有「自己」被 remove 時才會把 HTML 元素從畫面拿掉，
// 只移除外層 group 時標籤和端點會殘留在畫面上，所以要逐一移除
function RemoveMeasureItem( item )
{
	for ( const o of [ ...item.markers, item.label ] )
	{
		o.removeFromParent();
		o.element.remove();   // 保險：確保 HTML 元素一定被移除
	}
	item.group.removeFromParent();
	item.line.geometry.dispose();
}

function AddMeasurePoint( point, onSurface = true )
{
	if ( ! measure.current )
	{
		measure.current = CreateMeasureItem( point, onSurface );   // 第一點：開始新的一組
		return;
	}

	UpdateMeasureItem( measure.current, measure.current.a, point, onSurface );   // 第二點：完成這一組
	measure.items.push( measure.current );
	measure.current = null;
}

function ClearMeasure()
{
	if ( measure.current ) RemoveMeasureItem( measure.current );
	for ( const item of measure.items ) RemoveMeasureItem( item );
	measure.current = null;
	measure.items = [];
}

// 開 / 關量測模式；關閉時清除所有量測
export function SetMeasureMode( on )
{
	if ( ! measureRenderer )
	{
		console.warn( "SetMeasureMode：請先呼叫 SetupMeasureTool" );
		return;
	}

	measure.active = on;
	measureDownPos = null;
	measureRenderer.domElement.style.cursor = on ? "crosshair" : "";
	if ( ! on ) ClearMeasure();

    const btn = document.getElementById( "btnMeasure" );
    btn?.classList.toggle( "active", on );
    btn?.setAttribute( "aria-pressed", on );
}

// 目前是否在量測模式（給其他功能判斷用，例如量測中暫停點選零件）
export function IsMeasureMode()
{
	return measure.active;
}

// 切換量測模式
export function ToggleMeasureMode()
{
	SetMeasureMode( ! measure.active );
}