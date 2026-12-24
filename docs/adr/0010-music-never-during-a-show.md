# 0010: Music on the start and end screens, never during a show
Status: accepted (Alvaro picked the music, 2026-12-24)
Context: The site sounded empty. But during a show the microphone is open, and Glowy listens for close letter sounds like b and d, which music from the speakers could blur. She also has to pick those sounds out of his voice.
Decision: Backstage loops quietly on the start, sound check and happy end screens. It fades out as Glowy joins and stays off until the show ends. It is silent while the crisis lines are open and after a serious moment. A Music switch turns it off on that device. The tune was written for Glowy, so there is no licence to keep.
Consequences: Most browsers allow sound only after a tap, so a visit usually starts silent until she taps something. The music has its own AudioContext, so it can't delay Glowy's voice in Safari.
