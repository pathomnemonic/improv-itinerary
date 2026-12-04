#!/usr/bin/env ruby
# Adds the ShareExtension share extension to the Capacitor iOS project, so the iOS app is built with its share extension inside it.
# Run on the build machine after `npx cap sync ios` (see codemagic.yaml). It is safe to run twice: it does nothing if the extension target is already there.
#   ruby scripts/ios/add_share_extension.rb [path/to/App.xcodeproj]
# The Swift for the extension is in ios/App/ShareExtension (ShareViewController.swift, Info.plist, ShareExtension.entitlements), already committed.
# The extension and the app share the inbox through the App Group group.com.improvitinerary.app, so this script also makes sure the
# App target's own entitlements (ios/App/App/App.entitlements) carry that group; without it the app's ShareInboxPlugin cannot
# read the inbox the extension deposits, and shares would silently never arrive.
require 'xcodeproj'

ROOT = File.expand_path('../..', __dir__)
PROJECT = ARGV[0] || File.join(ROOT, 'ios/App/App.xcodeproj')
APP_GROUP = 'group.com.improvitinerary.app'
EXTENSION_ID_SUFFIX = 'ShareExtension'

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

# The extension is built with GENERATE_INFOPLIST_FILE off, so Xcode only expands
# build settings into keys that already exist in the extension's Info.plist. Archive
# validation reads the bundle identifier out of that processed plist, not out of the
# target's build settings: a plist without CFBundleIdentifier produces an appex whose
# identifier is (null), and ValidateEmbeddedBinary rejects the archive. Fail here,
# loudly, instead of twenty minutes later in the archive step.
extension_plist_path = File.join(ROOT, 'ios/App/ShareExtension/Info.plist')
extension_plist = File.exist?(extension_plist_path) ? File.read(extension_plist_path) : ''
unless extension_plist.include?('<key>CFBundleIdentifier</key>') &&
       extension_plist.include?('$(PRODUCT_BUNDLE_IDENTIFIER)')
  abort "ShareExtension/Info.plist at #{extension_plist_path} has no CFBundleIdentifier " \
        'set to $(PRODUCT_BUNDLE_IDENTIFIER); the archived extension would carry no ' \
        'bundle identifier and fail validation.'
end

proj = Xcodeproj::Project.open(PROJECT)

if proj.targets.any? { |t| t.name == 'ShareExtension' }
  puts 'The ShareExtension target is already in the project.'
  exit 0
end

app = proj.targets.find { |t| t.name == 'App' } or abort 'No target named App in the project.'
cfg = app.build_configurations.first.build_settings
bundle_id = cfg['PRODUCT_BUNDLE_IDENTIFIER'] or abort 'The App target has no bundle identifier.'
team = cfg['DEVELOPMENT_TEAM']
version = cfg['MARKETING_VERSION'] || '1.0'
build = cfg['CURRENT_PROJECT_VERSION'] || '1'
deploy = cfg['IPHONEOS_DEPLOYMENT_TARGET'] || '15.0'
extension_id = "#{bundle_id}.#{EXTENSION_ID_SUFFIX}"

extension = proj.new_target(:app_extension, 'ShareExtension', :ios, deploy)

# one group for the extension folder, so the project reads like the folders
extension_group = proj.main_group.new_group('ShareExtension', rel.call('ios/App/ShareExtension'))

swift_refs = Dir.glob(File.join(ROOT, 'ios/App/ShareExtension', '*.swift')).sort.map do |f|
  extension_group.new_file(File.basename(f))
end
abort 'No Swift sources found in ios/App/ShareExtension.' if swift_refs.empty?
extension.add_file_references(swift_refs)

# referenced by the INFOPLIST_FILE and CODE_SIGN_ENTITLEMENTS build settings below, not by a build phase
extension_group.new_file('Info.plist')
extension_group.new_file('ShareExtension.entitlements')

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

extension.build_configurations.each do |c|
  c.build_settings.merge!(common)
  c.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] = extension_id
  c.build_settings['PRODUCT_NAME'] = '$(TARGET_NAME)'
  c.build_settings['INFOPLIST_FILE'] = rel.call('ios/App/ShareExtension/Info.plist')
  c.build_settings['CODE_SIGN_ENTITLEMENTS'] = rel.call('ios/App/ShareExtension/ShareExtension.entitlements')
end

# the extension lives inside the iOS app
app.add_dependency(extension)

emb = app.build_phases.find { |p| p.isa == 'PBXCopyFilesBuildPhase' && p.name == 'Embed Foundation Extensions' }
emb ||= app.new_copy_files_build_phase('Embed Foundation Extensions')
emb.dst_subfolder_spec = '13' # PlugIns
emb.add_file_reference(extension.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }

proj.save
puts "Added the ShareExtension extension (#{extension_id}) to #{PROJECT}."
