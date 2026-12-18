import React from 'react'
import {createRoot} from 'react-dom/client'
import '@fontsource/lora/400.css'
import '@fontsource/pt-sans/400.css'
import './room.css'
import {Room} from './Room.js'
createRoot(document.getElementById('root')).render(React.createElement(Room))
