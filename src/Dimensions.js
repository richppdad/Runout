// GLB is Y-up in metres. All layout and projection calculations use mm.
import contract from './environment.json' with {type:'json'}

export const {revision,units,frame,modules,anchors,speakerContact}=contract
if(contract.schemaVersion!==1||units.glb!=='m'||units.scene!=='mm'||units.angle!=='rad')
  throw Error('Unsupported room contract')
export const rack={...contract.rack,pitch:contract.rack.clearance+contract.rack.board}
export const shelfY=row=>rack.top-row*rack.pitch
export const desk={...contract.desk,halfSpan:contract.desk.width/2-contract.desk.sideInset}
export const glbPath='environment/Runout-'+revision+'.glb'
