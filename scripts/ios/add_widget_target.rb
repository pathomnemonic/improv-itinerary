#!/usr/bin/env ruby
# Adds the GlanceWidget home screen widget extension to the Capacitor iOS project, so the iOS app is built with its widget inside it.
# Run on the build machine after `npx cap sync ios` (see codemagic.yaml). It is safe to run twice: it does nothing if the widget target is already there.
#   ruby scripts/ios/add_widget_target.rb [path/to/App.xcodeproj]
# The Swift for the widget is in ios/App/GlanceWidget (GlanceWidget.swift, Info.plist, GlanceWidget.entitlements), already committed.
# The widget and the app share glance.json through the App Group group.com.improvitinerary.app, so this script also makes sure the
# App target's own entitlements (ios/App/App/App.entitlements) carry that group; without it the app's WidgetBridgePlugin cannot
# write into the group container and the widget can only show its placeholder face.
require 'xcodeproj'

ROOT = File.expand_path('../..', __dir__)
PROJECT = ARGV[0] || File.join(ROOT, 'ios/App/App.xcodeproj')
APP_GROUP = 'group.com.improvitinerary.app'
WIDGET_ID_SUFFIX = 'GlanceWidget'

# paths are written relative to the folder that holds the .xcodeproj
base = File.dirname(PROJECT)
rel = ->(p) { Pathname.new(File.join(ROOT, p)).relative_path_from(Pathname.new(base)).to_s }

# The App target must carry the App Group entitlement. The file is committed and Capacitor sync does not
# regenerate it, so edit it in place; skip when the group is already listed.
entitlements_path = File.join(base, 'App', 'App.entitlements')
if File.exist?(entitlements_path)
  text = File.read(entitlements_path)
  unless text.include?(APP_GROUP)
    group_xml = "\t<key>com.apple.security.application-groups</key>\n" \
                "\t<array>\n" \
                "\t\t<string>#{APP_GROUP}</string>\n" \
                "\t</array>\n"
    abort "App.entitlements at #{entitlements_path} does not end with </dict></plist>; cannot add the App Group safely." unless text.include?('</dict>')
    File.write(entitlements_path, text.sub('</dict>', "#{group_xml}</dict>"))
    puts "Added the App Group #{APP_GROUP} to #{entitlements_path}."
  end
else
  File.write(entitlements_path, <<~PLIST)
    <?xml version="1.0" encoding="UTF-8"?>
    <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
    <plist version="1.0">
    <dict>
    \t<key>com.apple.security.application-groups</key>
    \t<array>
    \t\t<string>#{APP_GROUP}</string>
    \t</array>
    </dict>
    </plist>
  PLIST
  puts "Created #{entitlements_path} with the App Group #{APP_GROUP}."
end

# The widget target is built with GENERATE_INFOPLIST_FILE off, so Xcode only expands
# build settings into keys that already exist in the widget's Info.plist. Archive
# validation reads the bundle identifier out of that processed plist, not out of the
# target's build settings: a plist without CFBundleIdentifier produces an appex whose
# identifier is (null), and ValidateEmbeddedBinary rejects the archive. Fail here,
# loudly, instead of twenty minutes later in the archive step.
widget_plist_path = File.join(ROOT, 'ios/App/GlanceWidget/Info.plist')
widget_plist = File.exist?(widget_plist_path) ? File.read(widget_plist_path) : ''
unless widget_plist.include?('<key>CFBundleIdentifier</key>') &&
       widget_plist.include?('$(PRODUCT_BUNDLE_IDENTIFIER)')
  abort "GlanceWidget/Info.plist at #{widget_plist_path} has no CFBundleIdentifier " \
        'set to $(PRODUCT_BUNDLE_IDENTIFIER); the archived widget would carry no ' \
        'bundle identifier and fail validation.'
end

# The Live Activity needs NSSupportsLiveActivities in the widget
# extension's Info.plist. Add it if absent. (Settlement anchor
# repair: the key belongs to the top level dict, so the patch is
# anchored on the final </dict> before </plist>, not the first
# </dict> in the file, which closes the nested NSExtension dict.)
unless widget_plist.include?('<key>NSSupportsLiveActivities</key>')
  if widget_plist.include?("</dict>\n</plist>")
    patched = widget_plist.sub(
      "</dict>\n</plist>",
      "\t<key>NSSupportsLiveActivities</key>\n\t<true/>\n</dict>\n</plist>"
    )
    File.write(widget_plist_path, patched)
    puts "Added NSSupportsLiveActivities to #{widget_plist_path}."
  end
end

proj = Xcodeproj::Project.open(PROJECT)

if proj.targets.any? { |t| t.name == 'GlanceWidget' }
  puts 'The GlanceWidget target is already in the project.'
  exit 0
end

app = proj.targets.find { |t| t.name == 'App' } or abort 'No target named App in the project.'
cfg = app.build_configurations.first.build_settings
bundle_id = cfg['PRODUCT_BUNDLE_IDENTIFIER'] or abort 'The App target has no bundle identifier.'
team = cfg['DEVELOPMENT_TEAM']
version = cfg['MARKETING_VERSION'] || '1.0'
build = cfg['CURRENT_PROJECT_VERSION'] || '1'
deploy = cfg['IPHONEOS_DEPLOYMENT_TARGET'] || '15.0'
widget_id = "#{bundle_id}.#{WIDGET_ID_SUFFIX}"

widget = proj.new_target(:app_extension, 'GlanceWidget', :ios, deploy)

# one group for the widget folder, so the project reads like the folders
widget_group = proj.main_group.new_group('GlanceWidget', rel.call('ios/App/GlanceWidget'))

swift_refs = Dir.glob(File.join(ROOT, 'ios/App/GlanceWidget', '*.swift')).sort.map do |f|
  widget_group.new_file(File.basename(f))
end
abort 'No Swift sources found in ios/App/GlanceWidget.' if swift_refs.empty?
widget.add_file_references(swift_refs)

# referenced by the INFOPLIST_FILE and CODE_SIGN_ENTITLEMENTS build settings below, not by a build phase
widget_group.new_file('Info.plist')
widget_group.new_file('GlanceWidget.entitlements')

common = {
  'SWIFT_VERSION' => '5.0',
  'IPHONEOS_DEPLOYMENT_TARGET' => deploy,
  'TARGETED_DEVICE_FAMILY' => '1,2',
  'MARKETING_VERSION' => version,
  'CURRENT_PROJECT_VERSION' => build,
  'CODE_SIGN_STYLE' => 'Automatic',
  'GENERATE_INFOPLIST_FILE' => 'NO',
  'SKIP_INSTALL' => 'YES',
  'APPLICATION_EXTENSION_API_ONLY' => 'YES',
  'LD_RUNPATH_SEARCH_PATHS' => ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks'],
}
common['DEVELOPMENT_TEAM'] = team if team

widget.build_configurations.each do |c|
  c.build_settings.merge!(common)
  c.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] = widget_id
  c.build_settings['PRODUCT_NAME'] = '$(TARGET_NAME)'
  c.build_settings['INFOPLIST_FILE'] = rel.call('ios/App/GlanceWidget/Info.plist')
  c.build_settings['CODE_SIGN_ENTITLEMENTS'] = rel.call('ios/App/GlanceWidget/GlanceWidget.entitlements')
end

# the widget lives inside the iOS app
app.add_dependency(widget)

emb = app.new_copy_files_build_phase('Embed Foundation Extensions')
emb.dst_subfolder_spec = '13' # PlugIns
emb.add_file_reference(widget.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }

proj.save
puts "Added the GlanceWidget extension (#{widget_id}) to #{PROJECT}."
