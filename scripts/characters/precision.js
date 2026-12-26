import {joint,paint,sides,surface} from './sculpt.js';
import {face} from './face.js';
const {PI,cos,sin,abs}=Math;
const brass=paint('accent','#eab863',.315,.81,{clearcoat:.24});
const ivory=paint('secondary','#ffedcf',.38,.091,{clearcoat:.37});
const black=paint('gasket','#182b32',.58,.32);
const blue=paint('primary','#397fa3',.33,.154,{clearcoat:.55});
const display=paint('screen','#092633',.184,.29,{clearcoat:.6});
const lens=paint('glass','#b1efff',.08,.042,{transparent:true,opacity:.105,clearcoat:1});

function panels({skin,detail}){
 // Superelliptic profiles of the perimeter at each layer of an enclosure.
 return (parent,m,x,y,z,w,h,profile,n=.433,axis='z')=>{
  function power(a){return Math.sign(a)*abs(a)**n;}
  const path=profile.length-1;
  const segments=Math.max(16,Math.min(72,Math.ceil(120*Math.max(w,h))));
  return skin(parent,m,Math.ceil(segments*detail/4)*4/detail,path/detail,(u,v)=>{
    const f=path*v,i=Math.min(path-1,Math.floor(f));
    const [d,k]=profile[i].map((a,j)=>a+(profile[i+1][j]-a)*(f-i));
    const a=2*PI*u,X=-w*k*power(sin(a)),Y=h*k*power(cos(a));
    if(axis==='x')return [x+d,y+Y,z-X];
    if(axis==='y')return [x+X,y+d,z-Y];
    return [x+X,y+Y,z+d];
  });
 };
}
const bevel=(d,r)=>[[-d,0],[-d,1-r],[-d*.8,1-r*.25],[-d*.6,1],[d*.6,1],[d*.88,1-r*.4],[d,1-r],[d,0]];
const bezel=[[0,.93],[.02,.99],[.04,1],[.058,.98],[.066,.94],[.066,.89],[.061,.86],[.028,.849],[0,.875]];

export function tavi(rig){
 const {root,body,head,arms,cord,detail}=rig,panel=panels(rig);
 for(const s of sides){
  const x=s*.271;
  panel(root,blue,x,.126,.102,.218,.254,bevel(.092,.22),.431,'y');
  panel(root,black,x,.036,.102,.217,.252,bevel(.033,.25),.44,'y');
  panel(root,brass,x,.234,0,.15,.147,bevel(.062,.24),.65,'y');
  panel(root,black,x,.224,0,.154,.152,bevel(.019,.16),.65,'y');
  if(detail>.6)for(let j=-1;j<=1;j++)panel(root,black,x+j*.05,.12,-.152,.009,.033,bevel(.002,.35),.6);
 }
 // Parallel reveal and base sections keep the lower seam aligned through the corners.
 panel(body,brass,0,.327,0,.515,.356,bevel(.058,.16),.55,'y');
 panel(body,black,0,.392,0,.511,.355,bevel(.018,.13),.55,'y');
 panel(body,blue,0,.551,0,.544,.377,bevel(.153,.212),.55,'y');
 panel(body,black,0,.755,0,.351,.264,bevel(.087,.15),1,'y');
 panel(body,brass,0,.752,0,.362,.279,bevel(.021,.07),1,'y');
 panel(body,ivory,0,.699,0,.402,.31,bevel(.025,.13),1,'y');
 const screw=(parent,x,y,z,r=.026)=>{
  const dir=Math.sign(z);
  panel(parent,black,x,y,z,r*1.22,r*1.22,bevel(.005,.14),1);
  panel(parent,brass,x,y,z+dir*.006,r,r,bevel(.006,.28),1);
  cord(parent,black,[[x-r*.54,y-r*.32,z+dir*.012],[x+r*.54,y+r*.32,z+dir*.012]],r*.13,4);
 };
 panel(body,black,0,.55,.372,.273,.096,bevel(.013,.22),.57);
 for(let j=-4;j<=4;j++)panel(body,brass,j*.054,.55,.385,.008,.066,bevel(.007,.33),.62);
 for(const s of sides)screw(body,.37*s,.55,.351);
 // Hinged carrying handle with a ribbed grip.
 const handle=joint(head,'tavi-handle',0,1.72,0);
 cord(handle,brass,[[-.34,1.71,0],[-.324,1.871,0],[-.218,1.991,0],[0,2.014,0],[.233,1.982,0],[.326,1.87,0],[.34,1.71,0]],.043,41);
 cord(handle,black,[[-.186,1.997,0],[0,2.014,0],[.186,1.997,0]],.061);
 for(const s of sides){
  panel(head,brass,s*.331,1.713,0,.109,.071,bevel(.145,.43));
  panel(head,black,s*.331,1.793,0,.069,.066,bevel(.073,.29),1,'x');
  panel(head,brass,s*.402,1.793,0,.037,.037,bevel(.009,.17),1,'x');
  for(let i=1;i<=4;i++)panel(handle,brass,.049*i*s,2.013-.001*i*i,0,.064,.064,bevel(.006,.24),1,'x');
 }
 panel(head,blue,0,1.235,0,.642,.506,bevel(.409,.226));
 panel(head,black,0,1.235,-.107,.646,.511,bevel(.017,.031));
 panel(head,brass,0,1.235,-.409,.412,.317,bevel(.016,.21));
 panel(head,blue,0,1.235,-.43,.397,.304,bevel(.022,.31));
 for(let j=-2;j<=2;j++)panel(head,black,0,1.224+j*.056,-.454,.228,.013,bevel(.004,.5),.55);
 for(const s of sides)for(const d of sides)screw(head,.28*s,1.235+.194*d,-.453,.018);
 panel(head,ivory,0,1.235,.353,.612,.474,bevel(.127,.194));
 panel(head,brass,0,1.241,.472,.556,.394,bezel,.498);
 panel(head,black,0,1.241,.482,.484,.349,bevel(.025,.05));
 const screen=panel(head,display,0,1.241,.513,.469,.336,bevel(.015,.131),.54);
 face(rig,1.279,surface(screen));
 panel(head,lens,0,1.241,.537,.47,.328,[[0,1],[.036,.98],[.062,.84],[.078,.56],[.084,0]],.54);
 for(const [i,s] of sides.entries()){
  const arm=arms[i];
  panel(head,black,s*.644,1.26,0,.211,.211,bevel(.041,.24),1,'x');
  panel(head,brass,s*.687,1.26,0,.174,.174,bevel(.035,.29),1,'x');
  panel(head,blue,s*.732,1.26,0,.114,.114,bevel(.031,.29),1,'x');
  panel(head,brass,s*.761,1.26,0,.059,.059,bevel(.012,.36),1,'x');
  cord(head,black,[[s*.774,1.221,.033],[s*.774,1.299,-.033]],.009,6);
  panel(arm,black,s*.574,.618,0,.122,.122,bevel(.089,.2),1,'x');
  panel(arm,brass,s*.665,.618,0,.131,.131,bevel(.04,.29),1,'x');
  panel(arm,ivory,s*.708,.52,.055,.163,.204,bevel(.077,.221),.71,'x');
  panel(arm,blue,s*.783,.618,0,.102,.102,bevel(.024,.251),1,'x');
  panel(arm,brass,s*.708,.32,.081,.081,.061,bevel(.11,.24));
  panel(arm,black,s*.708,.282,.081,.06,.053,bevel(.067,.2),1,'x');
  for(const d of sides){
   const claw=joint(arm,'tavi-jaw-'+i+'-'+(d+1),s*.71,.276,.08);
   cord(claw,black,[[s*.71,.272,.08],[s*.71,.225,.08+d*.081],[s*.71,.169,.08+d*.058]],.027,12,.74);
   panel(claw,brass,s*.71,.168,.08+d*.059,.036,.026,bevel(.024,.19));
  }
 }
}

export function classic(rig){
 const {body,head,arms,loft,cord,bead}=rig;
 const crystal=paint('primary','#f26945',.23,.114,{clearcoat:1});
 const shell=paint('dome','#ffeab9',.088,.061,{clearcoat:.92,transparent:true,opacity:.235});
 const profile=[[.115,0,0],[.173,.317,.274],[.338,.577,.428],[.617,.718,.555],[.986,.768,.611],[1.338,.712,.542],[1.563,.523,.415],[1.722,.316,.265,-.051],[1.849,.144,.138,-.14],[1.984,.048,.063,-.077],[2.035,0,0,.017]];
 loft(head,crystal,profile,(x,y,z,a,v)=>[x,y,z,[.75+.25*sin(PI*v),.49+.51*v,.36+.64*v]],64,40);
 loft(head,shell,profile,(x,y,z)=>[x*1.056,1+(y-1)*1.046,z*1.051],64,40);
 const mask=loft(head,ivory,[[.511,0,0,0,.314],[.595,.381,.085,0,.462],[.734,.566,.145,0,.449],[1.051,.609,.173,0,.494],[1.302,.562,.148,0,.462],[1.436,.329,.076,0,.474],[1.456,0,0,0,.476]],(x,y,z)=>[x,y,z-.326*x*x],64,40);
 face(rig,1.089,surface(mask));
 for(const [i,s] of sides.entries()){
  const p=arms[i];
  loft(p,crystal,[[.224,0,0,s*.823,.07],[.352,.112,.154,s*.813,.107],[.542,.154,.186,s*.754,.052],[.739,.119,.141,s*.693,0],[.835,0,0,s*.666,-.061]]);
 }
 const orbit=joint(body,'classic-orbit',0,.342,0);
 const path=a=>[.761*sin(a),.342-.146*sin(a),.57*cos(a)];
 cord(orbit,brass,Array.from({length:65},(_,i)=>path(i*PI/32)),.015,72);
 bead(orbit,brass,path(-.781),.089);
 bead(orbit,ivory,path(.526),.054);
 bead(orbit,ivory,path(-1.131),.027);
}
