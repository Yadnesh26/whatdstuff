// The story contract for airplane-flight, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources: Cambridge Engineering "How wings really work" (Babinsky smoke-pulse
// footage: upper-surface air reaches the trailing edge first, transit times
// are NOT equal), ciechanow.ski/airfoil (lift is the net pressure force; flat
// plates lift at small angles; stall = upper boundary layer separating past the
// critical angle), NASA Glenn "Incorrect lift theory" (equal-transit predicts
// far too little lift), SKYbrary A320 (37.57 m long, 11.76 m tall, 34.1 m span
// / 35.8 m with sharklets, MTOW 73.5–78 t, cruise Mach 0.78), A320 wing area
// 122.6 m², 25° sweep.
// Disclosed simplifications: a generic narrow-body twinjet, not any one
// airline's aircraft; the airfoil flow is exact 2D potential flow (Joukowski
// with the Kutta condition), so separation at stall is drawn, not solved.
export default {
  angle:
    'The textbook story is wrong: air over the top of a wing does not "catch up" with the air ' +
    'underneath. It gets to the back first, by a lot. A wing is a machine for bending air ' +
    'downward, and the plane rides on the pressure difference that bending creates.',
  stat:
    'An airliner wing carries about 640 kg on every square metre: 78 tonnes held up by 123 m² ' +
    'of wing and a pressure difference you could not feel with your hand.',
  button: 'It flies by throwing air at the ground.',
  who:
    'Anyone who has looked out of the window seat at the wing flexing and wondered what is ' +
    'actually holding 78 tonnes up in the sky.',
  beats: [
    {
      idea:
        'The finished airliner in cruise: four forces in balance. Lift equals weight, thrust ' +
        'equals drag, so it neither climbs nor slows.',
      visuals: [
        'the complete, solid twinjet on a slim display sting, wind-tunnel smoke streaming past',
        'four force arrows: lift and weight equal and opposite, thrust and drag equal and opposite',
      ],
    },
    {
      idea:
        'Slice the wing: inside the cut is the airfoil, a rounded nose and a sharp tail, tilted ' +
        'a few degrees into the wind.',
      visuals: [
        'the wing cut at mid-span, revealing its airfoil cross-section',
        'a large airfoil section with smooth smoke streamlines bending around it',
      ],
    },
    {
      idea:
        'The myth: air over the top does not meet up with air underneath. Release a line of ' +
        'smoke puffs together and the top ones reach the tail first and never rejoin.',
      visuals: [
        'a vertical line of smoke puffs released at the same instant ahead of the airfoil',
        'the upper puffs racing over the top and leaving the lower puffs behind past the tail',
      ],
    },
    {
      idea:
        'Why: the wing bends the flow. Air rises to meet the nose and leaves the tail heading ' +
        'down. Curving air needs a pressure difference: low on top, high underneath.',
      visuals: [
        'upwash ahead of the nose and downwash behind the tail in the streamlines',
        'a pressure map around the section: deep low over the top, mild high below',
        'pressure arrows on the surface summing into one big lift arrow',
      ],
    },
    {
      idea:
        'Tilt it more and lift grows, until about 15°: then the air over the top can no longer ' +
        'follow the curve, it tears away, and lift collapses. That is a stall.',
      visuals: [
        'the airfoil pitching up through its angle of attack with a lift arrow growing',
        'the upper flow separating into a turbulent wake and the lift arrow shrinking',
      ],
    },
    {
      idea:
        'Slow down and you need more wing. For takeoff and landing, slats slide out of the nose ' +
        'and flaps roll out of the back, making the wing bigger and more curved.',
      visuals: [
        'slats extending from the leading edge, Fowler flaps tracking aft and down',
        'the streamlines bending harder around the high-lift wing',
      ],
    },
    {
      idea:
        'Thrust only has to beat drag, not hold the plane up. The engines shove air backward; ' +
        'the wings do the lifting.',
      visuals: [
        'a turbofan with its fan spinning, a jet of air leaving the back',
        'the thrust arrow matched against the drag arrow',
      ],
    },
    {
      idea:
        'Steering is just changing lift in one place. Ailerons roll it, the elevator pitches it, ' +
        'the rudder yaws it.',
      visuals: [
        'one aileron up, the other down, the plane rolling on its sting',
        'the elevator deflecting and the nose pitching; the rudder swinging and the nose yawing',
      ],
    },
    {
      idea:
        'Put it together: a wing turning a river of air downward, the whole way across the ' +
        'sky. Spinning tip vortices trail behind it.',
      visuals: [
        'the full aircraft with a downwash sheet and two wingtip vortices trailing behind',
      ],
    },
  ],
};
