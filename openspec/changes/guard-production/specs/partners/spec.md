# Spec Delta

## Purpose
Security decides which other companies our apps talk to, and with which data. A team asks with one command, a person answers, and it ends by itself. The file stands in `company-specs/partner-and-exception`, the way itself in `platform-clusters/app-network`.

## ADDED Requirements

### Requirement: Asking takes one command
`pave partner request` SHALL ask for the app or the agent, the reason and the data that leaves us. It SHALL say at once whether we have checked this company before, and when the answer comes. An agent SHALL not ask, and asking SHALL open nothing.

#### Scenario: Ines needs the identity check
- **WHEN** Ines asks for `identity-check` for `merchant-app`, to check that a business is real, and names what leaves us: name, address, company number
- **THEN** they read "We already checked this company, in October. Sent to Security as P-17. Answer today."

### Requirement: One person from Security answers the same working day
One person from Security who did not ask SHALL say yes, for one year at most, or no with the reason. That one yes is enough, also for production. For a company we have checked, the answer SHALL come on the same working day. For a new one it SHALL say what comes first: contract, papers and risk. That takes weeks, and no yes SHALL come before it.

#### Scenario: Daniel says yes
- **WHEN** Daniel says yes to P-17 at 14:20, until 24 December 2027
- **THEN** the partner's file opens to `merchant-app`, with these three kinds of data
- **AND** Ines reads what is left to do: add `partner/identity-check` to `calls` in app.yaml

### Requirement: A yes is for one app and one direction
A yes SHALL open the partner to the one app or agent (`agent/<name>`) that was asked for, and to no other. Another one, more data, or a call from the partner to us SHALL be a new request.

#### Scenario: The card processor and payments
- **GIVEN** the card processor may call `refunds`, and no other app of ours
- **WHEN** Owen opens `payments` to `partner/card-processor`
- **THEN** `app / check` refuses the line, and names `pave partner request card-processor`

### Requirement: Asked again before the end
Sixty days before an end, the team SHALL be asked whether it still needs the partner, and Security whether it may stay. Without a new yes, nothing new SHALL ship with this partner after the end, and what runs keeps its way.

#### Scenario: P-4 runs out
- **GIVEN** the yes for `refunds` and the card processor ended yesterday
- **WHEN** Sofia puts the next version of `refunds` live
- **THEN** it is refused, and the answer names P-4 and Security
- **AND** customers still get their money back, through the version that runs

### Requirement: One person closes a partner
One person from Security SHALL be able to close a partner, for one app or for all, in both directions. Everybody who used it SHALL be told, and opening it again takes two people. When an app no longer calls a partner, the partner's file SHALL no longer name that app.

#### Scenario: Thieves at the card processor
- **WHEN** Amara closes the card processor at 22:10
- **THEN** within five minutes no app of ours reaches it, and it reaches none
- **AND** whoever is on call hears why `payments` and `refunds` can't work

#### Scenario: No longer needed
- **WHEN** Ines takes `partner/identity-check` out of app.yaml, and that version is live
- **THEN** P-17 is closed, and Ines has the task to end the key
