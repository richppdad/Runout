import React from 'react'
import {createRoot} from 'react-dom/client'
import '@fontsource/lora/400.css'
import '@fontsource/pt-sans/400.css'
import './fonts/raleway.css'
import './room.css'
import './clearGlass.css'
import {Room} from './Room.js'
// Defer access so even a denied localStorage getter is handled by load().
const storage={
  getItem:key=>window.localStorage.getItem(key),
  setItem:(key,value)=>window.localStorage.setItem(key,value)
}
createRoot(document.getElementById('root')).render(React.createElement(Room,{storage}))
