# 0006: Motion is on by default, with our own switch
Status: accepted (Alvaro, 2026-12-21)
Context: The arena and Glowy's body language are a big part of the show. Many devices have "reduce motion" on without the owner knowing, which would leave the show looking frozen.
Decision: Ignore the device's reduced motion setting. Every screen with a top bar has a Motion switch, remembered on that device. Off stops all movement, through `data-motion="off"` on `<html>`.
Consequences: She sees the lively show straight away. Someone who gets dizzy or distracted by movement must switch it off once per device, so the switch stays visible, and nothing flashes or moves behind the words she reads.
