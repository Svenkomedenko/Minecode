@tool
extends EditorPlugin

var _export_plugin: QuestExportPlugin


func _enter_tree() -> void:
	_export_plugin = QuestExportPlugin.new()
	add_export_plugin(_export_plugin)


func _exit_tree() -> void:
	remove_export_plugin(_export_plugin)
	_export_plugin = null


class QuestExportPlugin extends EditorExportPlugin:
	func _get_name() -> String:
		return "BijeliRubQuest"

	func _supports_platform(platform: EditorExportPlatform) -> bool:
		return platform is EditorExportPlatformAndroid

	# Godot spaja aktivnosti načinom „mergeOnlyAttributes“, pa bi intent-filter upisan
	# izravno u predložak manifesta bio odbačen.
	func _get_android_manifest_activity_element_contents(_platform: EditorExportPlatform, _debug: bool) -> String:
		return """
			<intent-filter>
				<action android:name="android.intent.action.MAIN" />
				<category android:name="android.intent.category.DEFAULT" />
				<category android:name="com.oculus.intent.category.VR" />
			</intent-filter>
"""
