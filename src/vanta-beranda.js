
import * as THREE from 'three';
import BIRDS from 'vanta/dist/vanta.birds.min.js';
console.log('VANTA BIRDS MODULE:', BIRDS);
console.log('TYPE:', typeof BIRDS);


let vantaEffect = null;

window.addEventListener('DOMContentLoaded', () => {
    if (vantaEffect) return;

    vantaEffect = BIRDS.default({
        el: document.body,
        THREE: THREE,
        mouseControls: true,
        touchControls: true,
        gyroControls: false,
        minHeight: 200.00,
        minWidth: 200.00,
        scale: 1.00,
        scaleMobile: 1.00,
        backgroundColor: 0x7192f,
        color1: 0xff3366,
        color2: 0xff6688,
        birdSize: 1.20,
        wingSpan: 25.00,
        speedLimit: 3.50,
        separation: 20.00,
        alignment: 20.00,
        cohesion: 20.00,
        quantity: 3.50
    });
});

window.addEventListener('pagehide', () => {
    if (vantaEffect) {
        vantaEffect.destroy();
        vantaEffect = null;
    }
});
