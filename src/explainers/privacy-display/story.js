// The story contract for privacy-display, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources:
//  - Samsung Display / UL Solutions verification (Android Authority, Digital
//    Today, OLED-Info, 2026-02/03): Flex Magic Pixel panel, first shipped on
//    the Galaxy S26 Ultra. Side luminance 3.5% of the front at 45 degrees,
//    0.9% or less at 60 degrees, verified up, down, left and right. Samsung:
//    "panel design technology and a fine deposition process that control
//    subpixels just a few micrometres in size to adjust the degree of light
//    diffusion". The black matrix (the light-blocking grid between subpixels)
//    was made multi-layer. Combined with the polarizer-free LEAD panel it is
//    branded LEAD 2.0.
//  - SamMobile / Samsung support copy: two pixel types, Narrow and Wide.
//    Privacy off: both on, wide viewing. Privacy on: narrow stay on, wide run
//    at a minimal level. Maximum Privacy narrows it further. Partial mode
//    hides only notification pop-ups. Quick Panel toggle or auto per app.
//  - Pasquale Pillitteri / vernonchan.com (secondary): three wide-angle plus
//    three narrow-angle subpixels per pixel; the multi-layer black matrix is a
//    stacked ring around each narrow subpixel that only lets near-straight
//    light out.
//  - Phone: Galaxy S26 Ultra, 163.6 x 78.1 x 7.9 mm, 6.9-inch flat OLED.
//
// Disclosed inferences (Samsung has not published them): the exact subpixel
// layout, the well height, the number of stacked black layers, and the
// emission profile between the measured points. The macro view is drawn
// hugely enlarged; light paths are drawn from each subpixel's centre and
// bend once, where they leave the cover glass.
export default {
  angle:
    'The privacy screen is not a film on the glass. Half the pixels in the panel sit at ' +
    'the bottom of tiny black wells that only let straight-ahead light out. Switch the ' +
    'other half off and only the person directly in front can see anything.',
  stat: 'At 45 degrees to the side the screen gives off 3.5% of the light you see head-on (UL Solutions).',
  button: 'Half the pixels, aimed only at you.',
  who:
    'Anyone who has tilted their phone away on a train, or bought a privacy screen ' +
    'protector and hated how dim it made everything.',
  beats: [
    {
      idea:
        'The finished thing: a phone whose screen is bright from the front and goes black ' +
        'when turned away, with nothing stuck on the glass, and it can be switched on and off.',
      visuals: [
        'the complete, solid phone standing on a turntable on the plinth, screen lit',
        'the phone turning away with privacy off: the screen stays bright at an angle',
        'the same turn with privacy on: the screen goes dark at an angle, bright again head-on',
      ],
    },
    {
      idea:
        'Magnify the panel and its subpixels come in two kinds: ordinary wide ones, and ' +
        'narrow twins sunk inside wells of stacked black layers.',
      visuals: [
        'a magnified block of the panel cut through one row of subpixels',
        'the cover glass lifting off to show the grid from above',
        'wide subpixels in open windows beside narrow subpixels in deep black wells',
        'the layer stack visible on the cut face: substrate, transistors, emitters, encapsulation, black matrix, glass',
      ],
    },
    {
      idea:
        'A wide subpixel works like every OLED: light leaves in all directions, so anyone ' +
        'beside you can read the screen.',
      visuals: [
        'only the wide subpixels lit, rays fanning out from each one',
        'rays bending outward as they leave the cover glass, spreading far to the sides',
      ],
    },
    {
      idea:
        'A narrow subpixel shines up a well of stacked black rings. Steep light hits the ' +
        'walls and is absorbed; only near-straight light escapes.',
      visuals: [
        'only the narrow subpixels lit, rays fanning out from each one',
        'steep rays stopping dead on the stacked black layers',
        'a slim bundle of straight rays leaving through the glass',
      ],
    },
    {
      idea:
        'Privacy mode is just a choice of which pixels to drive. Off: both kinds are lit and ' +
        'light goes everywhere. On: the wide ones drop to a minimum and the narrow ones ' +
        'carry the picture, so the light leaving the screen collapses into a narrow cone.',
      visuals: [
        'both kinds lit, a wide spray of light',
        'the wide subpixels dimming down, the spray collapsing to a narrow beam',
        'a readout naming which mode is on',
      ],
    },
    {
      idea:
        'Measured: at 45 degrees the screen gives off 3.5% of the light you see head-on, ' +
        'and under 1% at 60 degrees. The wells are square, so it works up, down, left and right.',
      visuals: [
        'a light meter on a swinging arm circling the phone at screen height',
        'a beam from the screen to the meter that fades as the arm swings out',
        'readouts at 0, 45 and 60 degrees',
      ],
    },
    {
      idea:
        'Because it is done pixel by pixel, the phone can make just part of the screen ' +
        'private: in partial mode only a pop-up notification switches to narrow pixels.',
      visuals: [
        'a notification banner dropping onto a lit screen',
        'the phone turned away: the rest of the screen still readable, the banner black',
      ],
    },
    {
      idea: 'Back to the phone: no film, no filter, just half the pixels aimed only at you.',
      visuals: ['the complete phone turning with privacy on, free to orbit'],
    },
  ],
};
