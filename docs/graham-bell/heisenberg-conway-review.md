# Heisenberg → Conway Way: later review

User report: many Conway transforms look as though they zoom the artwork. Snub looks like wide-angle or spherical distortion. Several operators appear nonfunctional.

Requested scope: review these behaviors later across the Heisenberg exports, not just one tiling or one operator. This note is not authorization to change the algorithms now.

## Quick source inspection

- The current planar adapter temporarily closes the drawing with a thin back and boundary skirt, applies the existing solid operators, then projects the result back onto the original frame.
- Snub expands to dual of gyro. Gyro explicitly normalizes original vertices and face centers to unit-length vectors inside its own algorithm. Disabling the parser's final normalization does not disable those internal steps.
- This provides a concrete reason for radial/spherical-looking displacement on flat grids; it is not necessarily a camera zoom.
- Other operators may move faces outside the fixed frame, overlap them, or turn them edge-on; the projection clips and omits faces accordingly.
- Some operators require particular face types or suitable closed topology. Face-size filters and already-satisfied adjustments can also leave geometry unchanged. These are distinct from workload limits.

## Review goal

Separate genuine failures from valid-but-unhelpful solid behavior on planar inputs. Compare representative tilings and operator sequences, retain existing solid behavior for Graham Bell, and consider explicit planar placement rules for Conway Way. Do not silently normalize every result to fit, because that could conceal the underlying distortion.

No exhaustive operator survey or reproduction of the user's exact input was performed during this quick inspection.

## Approved direction

The user subsequently approved genuine planar placement for both Heisenberg and Approximation Again drawings, leaving Graham Bell's solid engine unchanged. The workbench now uses boundary-safe flat variants and explicitly identifies operations without planar rules. Sphere-based behavior is not a valid fallback for these drawings. The original-pattern blur request is display-only and must not influence geometry.
