class_name SkiInput
extends RefCounted
## Namjere igrača za jedan okvir (isto što i `SkiInput` u contracts.ts).

## -1 lijevo .. 1 desno.
var steer := 0.0
## 0..1: jači rubnik, uži rez.
var edge := 0.0
## 0..1 plug.
var wedge := 0.0
## 0..1 bočno kočenje.
var brake := 0.0
## 0..1 spust u „jajetu“.
var tuck := 0.0
## Zamah štapovima, 0..1.
var pole := 0.0
## Drži se dok se skok priprema; skok nastaje otpuštanjem.
var jump := false
## -1 težina natrag .. 1 naprijed.
var fore_aft := 0.0


func clear() -> void:
	steer = 0.0
	edge = 0.0
	wedge = 0.0
	brake = 0.0
	tuck = 0.0
	pole = 0.0
	jump = false
	fore_aft = 0.0
